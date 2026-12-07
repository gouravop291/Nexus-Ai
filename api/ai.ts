// Vercel Serverless Function: /api/ai
// This runs on the server - API keys are NEVER exposed to the client.
// Configure FREELLM_API_KEY and FREELLM_API_URL in Vercel Environment Variables.

import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AIGradeRequest, AIGradeResponse } from '../src/types';

// Optional override for the model; falls back to a sensible default when unset.
const FREELLM_MODEL = process.env.FREELLM_MODEL || 'gpt-3.5-turbo';

interface GradePromptParams {
  questionText: string;
  rubric: string;
  studentAnswer: string;
  maxMarks: number;
}

function buildGradingPrompt({ questionText, rubric, studentAnswer, maxMarks }: GradePromptParams): string {
  return `You are an expert teacher grading a student's answer fairly and constructively.

QUESTION:
${questionText}

RUBRIC / MODEL ANSWER:
${rubric}

STUDENT'S ANSWER:
${studentAnswer}

MAX MARKS: ${maxMarks}

GRADING INSTRUCTIONS:
1. Evaluate the student's answer against the rubric/model answer
2. Award marks from 0 to ${maxMarks} (can be partial marks)
3. Be fair - reward correct understanding even if phrasing differs
4. Deduct marks for missing key concepts, factual errors, or incomplete answers
5. Write concise, constructive feedback (2-3 sentences)
6. Provide 1-2 specific improvement tips

RESPOND IN THIS EXACT JSON FORMAT (no extra text):
{
  "marksAwarded": <number 0-${maxMarks}>,
  "feedback": "<constructive feedback>",
  "improvementTips": "<1-2 specific tips>"
}`;
}

async function gradeWithFreellm(
  prompt: string,
  maxMarks: number
): Promise<AIGradeResponse> {
  const apiKey = process.env.FREELLM_API_KEY;
  const apiUrl = process.env.FREELLM_API_URL;

  if (!apiKey) {
    return {
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: 'FREELLM_API_KEY is not configured. Set it in the server environment variables.',
    };
  }

  if (!apiUrl) {
    return {
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: 'FREELLM_API_URL is not configured. Set it in the server environment variables.',
    };
  }

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: FREELLM_MODEL,
        messages: [
          {
            role: 'system',
            content:
              'You are a fair and constructive teacher grading student answers. Always respond with valid JSON only.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 1000,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`FreeLLM API error: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const content: string | undefined = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error('Empty response from FreeLLM');
    }

    let parsed: { marksAwarded: number; feedback: string; improvementTips: string };
    try {
      parsed = JSON.parse(content);
    } catch {
      // Try to extract JSON if wrapped in markdown
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('Invalid JSON response from FreeLLM');
      }
    }

    // Validate marks
    const marksAwarded = Math.max(0, Math.min(maxMarks, Math.round(parsed.marksAwarded)));

    return {
      success: true,
      marksAwarded,
      feedback: parsed.feedback || 'Answer evaluated.',
      improvementTips: parsed.improvementTips || 'Review the model answer for improvements.',
    };
  } catch (error) {
    console.error('FreeLLM grading error:', error);
    return {
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { rubric, studentAnswer, maxMarks, questionText } = req.body as AIGradeRequest;

    // Validate required fields
    if (!rubric || !studentAnswer || maxMarks === undefined || !questionText) {
      return res.status(400).json({
        success: false,
        marksAwarded: 0,
        feedback: '',
        improvementTips: '',
        error: 'Missing required fields: rubric, studentAnswer, maxMarks, questionText',
      });
    }

    // Validate maxMarks
    if (maxMarks < 0 || maxMarks > 100) {
      return res.status(400).json({
        success: false,
        marksAwarded: 0,
        feedback: '',
        improvementTips: '',
        error: 'maxMarks must be between 0 and 100',
      });
    }

    const prompt = buildGradingPrompt({ questionText, rubric, studentAnswer, maxMarks });
    const result = await gradeWithFreellm(prompt, maxMarks);

    return res.status(200).json(result);
  } catch (error) {
    console.error('API handler error:', error);
    return res.status(500).json({
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: 'Internal server error',
    });
  }
}
