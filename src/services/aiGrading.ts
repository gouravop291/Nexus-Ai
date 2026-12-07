// AI Grading Service - Client-side function that calls the serverless API.
// The API key (FREELLM_API_KEY) and endpoint (FREELLM_API_URL) are server-side only
// and are NEVER exposed to the browser.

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
  }>
): Promise<Array<AIGradeResponse & { questionText: string }>> {
  const results = await Promise.all(
    questions.map(async (q) => {
      const result = await gradeAnswer({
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

// Fallback grading for when the AI service is unavailable.
export function fallbackGrade(
  rubric: string,
  studentAnswer: string,
  maxMarks: number
): AIGradeResponse {
  // Simple keyword matching fallback
  const rubricKeywords = rubric.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const answerWords = studentAnswer.toLowerCase().split(/\s+/);

  let matches = 0;
  for (const keyword of rubricKeywords) {
    if (answerWords.some((w) => w.includes(keyword) || keyword.includes(w))) {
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
