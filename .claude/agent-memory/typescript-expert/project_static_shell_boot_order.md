---
name: static-shell-boot-order
description: In the prerendered app document, route modules run before entry.client.tsx, so anything that must run first belongs in the head script; report-only policy violations are invisible to CDP logs
metadata:
  type: project
---

React Router's inline script imports the matched route modules first and `entry.client` last. A "first import" in `entry.client.tsx` or `root.tsx` is still too late for a library switch, because shared chunks run before the importing file.

**Why:** zod's `jitless` switch set from a module left one `eval` policy report per page load. Setting `window.__zod_globalConfig` in `app/lib/shell/head-script.ts` removed it (a unit test pins that name).

**How to apply:** put must-run-first code in `HEAD_SCRIPT`. To check the policy in headless Chrome, listen for the DOM event `securitypolicyviolation` from `Page.addScriptToEvaluateOnNewDocument`: `Log.entryAdded` and the console stay empty for a report-only policy, so a clean log proves nothing. Always run a control with an injected inline script.
