import { MarkdownIt } from '../../vendor/editor-deps.js';
import { applyRules } from './markdown-rules.js';

export const createMarkdown = () => applyRules(new MarkdownIt({ html:false }), location.href, {edit:true});
