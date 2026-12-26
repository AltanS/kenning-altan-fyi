/**
 * Workflow Template Registry
 *
 * Centralizes all workflow templates for registration.
 */

import type { WorkflowTemplateWithHandlers } from '#app/workflows/types';
import { dummyWorkflowTemplate } from './dummy-workflow';
import { endedTemplates } from './ended-jobs';
import { translateHeadwordTemplate } from './translate-headword';
import { translatePhraseTemplate } from './translate-phrase';

/**
 * All workflow templates with their handler references.
 */
export const workflowTemplates: WorkflowTemplateWithHandlers[] = [
  dummyWorkflowTemplate,
  translateHeadwordTemplate,
  translatePhraseTemplate,
  ...endedTemplates,
];

// Re-export individual templates for direct access
export { dummyWorkflowTemplate } from './dummy-workflow';
export { translateHeadwordTemplate } from './translate-headword';
export { translatePhraseTemplate } from './translate-phrase';
export { endedTemplates } from './ended-jobs';
