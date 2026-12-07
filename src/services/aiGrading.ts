// AI Grading Service - Client-side function that calls the serverless API
// The API keys are NEVER exposed on the client - they're only on the server

import type { AIGradeRequest, AIGradeResponse } from '../types';

const API_ENDPOINT = '/api/ai';

export async function gradeAnswer(request: AIGradeRequest): Promise<AIGradeResponse> {
  try {
    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('AI Grading error:', error);
    return {
      success: false,
      marksAwarded: 0,
      feedback: '',
      improvementTips: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

export async function gradeMultipleAnswers(
  questions: Array<{
    questionText: string;
    rubric: string;
    studentAnswer: string;
    maxMarks: number;
  }>,
  provider: 'claude' | 'freellm' = 'claude'
): Promise<Array<AIGradeResponse & { questionText: string }>> {
  const results = await Promise.all(
    questions.map(async (q) => {
      const prompt = buildGradingPrompt(q.questionText, q.rubric, q.studentAnswer, q.maxMarks);
      const result = await gradeAnswer({
        provider,
        prompt,
        rubric: q.rubric,
        studentAnswer: q.studentAnswer,
        maxMarks: q.maxMarks,
        questionText: q.questionText,
      });
      return { ...result, questionText: q.questionText };
    })
  );
  return results;
}

function buildGradingPrompt(
  questionText: string,
  rubric: string,
  studentAnswer: string,
  maxMarks: number
): string {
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

// Fallback grading for when AI is unavailable
export function fallbackGrade(
  _questionText: string,
  rubric: string,
  studentAnswer: string,
  maxMarks: number
): AIGradeResponse {
  // Simple keyword matching fallback
  const rubricKeywords = rubric.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  const answerWords = studentAnswer.toLowerCase().split(/\s+/);

  let matches = 0;
  for (const keyword of rubricKeywords) {
    if (answerWords.some(w => w.includes(keyword) || keyword.includes(w))) {
      matches++;
    }
  }

  const matchRatio = rubricKeywords.length > 0 ? matches / rubricKeywords.length : 0;
  const marksAwarded = Math.round(matchRatio * maxMarks);

  return {
    success: true,
    marksAwarded: Math.min(marksAwarded, maxMarks),
    feedback: 'Auto-graded using keyword matching (AI unavailable). Teacher review recommended.',
    improvementTips: 'Provide more specific details matching the rubric keywords.',
  };
}