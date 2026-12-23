#!/usr/bin/env node
/**
 * hook-question — the four rules of a question, injected at the moment the question
 * is being written.
 *
 * Runs on `PreToolUse` with matcher `AskUserQuestion`. Zero cost when there is no
 * question; fires EVERY time there is one.
 *
 * Why a hook and not only the skill: the skill `explain-to-the-human` fires when its
 * description matches the human's REQUEST, and the moment it matters most — writing
 * the question — is the agent's initiative. Initiative is exactly what fails. Here the
 * injection is deterministic.
 *
 * The four chosen are the ones that failed most in practice, not the most important
 * in the abstract. The other nine are in the skill.
 *
 */

const RULES = [
  'Rules for this question (skill `explain-to-the-human`, automatic reinforcement):',
  '1. ZERO bare identifiers — no BR-…, D…, L…, class name or acronym on its own. Describe the',
  '   concept; the identifier, if needed, goes in parentheses at the END of the sentence.',
  '2. The recommended option is the FIRST one and carries "(Recommended)" in its label, with the',
  '   reason in one sentence. A question without a recommendation hands the analysis back.',
  '3. Each option states the CONCRETE CONSEQUENCE of choosing it, including the cost — what changes',
  '   for a real person, with a number instead of a qualifier. Never "simpler" or "safer".',
  '4. Say what does NOT change. One line closing the scope avoids half of the follow-up questions.',
  '',
  'And the test: to answer, would they need to open a file? If so, the missing context goes into',
  'the question.',
].join('\n');

// The hook's input arrives as JSON on stdin. We do not need it to decide — the matcher
// already guaranteed the trigger — but we consume it so the pipe is not left open.
let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: RULES,
      },
    }),
  );
});
// stdin closed (run without a pipe): answer the same, so nothing hangs.
process.stdin.on('error', () => process.exit(0));
