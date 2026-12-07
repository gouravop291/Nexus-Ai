// Vercel Serverless Function: /api/ai
// This runs on the server - API keys are NEVER exposed to the client
// Configure CLAUDE_API_KEY and FREELLM_API_KEY in Vercel Environment Variables

import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { AIGradeRequest, AIGradeResponse } from '../src/types';

const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY;
const FREELLM_API_KEY = process.env.FREELLM_API_KEY;
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-3-5-sonnet-20241022';
const FREELLM_MODEL = process.env.FREELLM_MODEL || 'gpt-3.5-turbo';

const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
const FREELLM_API_URL = process.env.FREELLM_API_URL || 'https://api.openai.com/v1/chat/completions';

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

async function callClaude(prompt: string, maxMarks: number): Promise<AIGradeResponse> {
  if (!CLAUDE_API_KEY) {
    return { success: false, marksAwarded: 0, feedback: '', improvementTips: '', error: 'CLAUDE_API_KEY not configured' };
  }

  try {
    const response = await fetch(CLAUDE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        max_tokens: 1000,
        temperature: 0.3,
        system: 'You are a fair and constructive teacher grading student answers. Always respond with valid JSON only.',
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Claude API error: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const content = data.content?.[0]?.text?.trim();

    if (!content) {
      throw new Error('Empty response from Claude');
    }

    // Parse JSON from response
    let parsed: { marksAwarded: number; feedback: string; improvementTips: string };
    try {
      parsed = JSON.parse(content);
    } catch {
      // Try to extract JSON if wrapped in markdown
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('Invalid JSON response from Claude');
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
    console.error('Claude grading error:', error);
    return {
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

async function callFreellm(prompt: string, maxMarks: number): Promise<AIGradeResponse> {
  if (!FREELLM_API_KEY) {
    return { success: false, marksAwarded: 0, feedback: '', improvementTips: '', error: 'FREELLM_API_KEY not configured' };
  }

  try {
    const response = await fetch(FREELLM_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${FREELLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: FREELLM_MODEL,
        messages: [
          { role: 'system', content: 'You are a fair and constructive teacher grading student answers. Always respond with valid JSON only.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 1000,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`FreeLLM API error: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error('Empty response from FreeLLM');
    }

    let parsed: { marksAwarded: number; feedback: string; improvementTips: string };
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error('Invalid JSON response from FreeLLM');
    }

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
    const { provider, prompt, rubric, studentAnswer, maxMarks, questionText } = req.body as AIGradeRequest;

    // Validate required fields
    if (!provider || !prompt || !rubric || !studentAnswer || maxMarks === undefined || !questionText) {
      return res.status(400).json({
        success: false,
        marksAwarded: 0,
        feedback: '',
        improvementTips: '',
        error: 'Missing required fields: provider, prompt, rubric, studentAnswer, maxMarks, questionText',
      });
    }

    // Validate provider
    if (provider !== 'claude' && provider !== 'freellm') {
      return res.status(400).json({
        success: false,
        marksAwarded: 0,
        feedback: '',
        improvementTips: '',
        error: 'Invalid provider. Must be "claude" or "freellm"',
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

    // Call appropriate provider
    let result: AIGradeResponse;
    if (provider === 'claude') {
      result = await callClaude(prompt, maxMarks);
    } else {
      result = await callFreellm(prompt, maxMarks);
    }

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