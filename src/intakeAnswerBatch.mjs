// Drafts belong to a particular request, even when a later round belongs to the same file.
export function answerBatchKey(job) {
  const request = job.clarificationRequest || {};
  return JSON.stringify([job.id, request.id || "", job.activeQuestions || []]);
}

export function answerAt(job, answers, index) {
  const id = job.clarificationRequest?.items?.[index]?.id;
  return answers[index] ?? (id ? answers[id] : "") ?? "";
}

export function collectBatchAnswers(job, drafts) {
  const questions = job.activeQuestions || [];
  const answers = {};
  for (const [index] of questions.entries()) {
    const value = String(answerAt(job, drafts, index)).trim();
    if (!value) continue;
    answers[job.clarificationRequest?.items?.[index]?.id || index] = value;
  }
  const count = Object.keys(answers).length;
  return { answers, count, complete: count > 0 && count === questions.length };
}
