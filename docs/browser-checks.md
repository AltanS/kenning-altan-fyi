# Browser checks

Manual, headed browser checks. A headless run is not a substitute here: hover
styles do not apply, scrollbars are hidden, and a microphone permission prompt
does not behave. Each entry records what was driven, in which browser, and what
was seen.

## Model gates and doors

Date: 2026-12-27
Browser: Chrome 159.0.8154.112 and Chrome 156.0.8078.79, headed in a private X
server and driven with puppeteer-core. The questions of the browser were answered
with real mouse clicks. Firefox 154.0.1 for the question only.
Target: the local production build behind a TLS front at `https://kenning.test`.
Every provider and every home server was a small server on this machine. Chrome
was told with `--host-resolver-rules` which names lead there, and with
`--ip-address-space-overrides` which ports count as public, home network or this
computer. No real provider was asked, and the keys were invented.

Each check ran twice where it says "both ways": once with the policy from
`server.ts`, once with the policy from `public/sw.js` while our server was gone.

1. **The gate for Anthropic cannot reach another host.** Both ways. It reached
   its own address. `fetch` to another cloud host, to our own server and to this
   computer failed, and so did a WebSocket, an EventSource and an `import()`. None
   of those servers saw a request. A gate for `evil`, and a gate for plain http,
   did not start.
2. **A loopback gate cannot reach a public address.** It was started for one port
   of this computer and told to ask a public host. The host saw nothing, and
   Chrome did not even ask its question, because the policy refuses first.
3. **The course maker cannot reach anything.** Both ways, the same six ways out
   as in 1, and no server saw a request. This was a build with `MAKER_POLICY` of
   `app/lib/ai/model/gate-rpc.ts`. Until the maker gets its answers through the
   page, `app/lib/shell/policy.ts` still names `https://openrouter.ai` for it.
   Repeat this check when that changes.
4. **A door reaches its one address.** Plain http to `192.168.77.10`, and to the
   name `nas`, was answered after "Allow". A door for `nas` that was told to ask a
   public host was refused by its policy. A door for a public name did not start.
   A gate cannot replace the door: Chrome blocks plain http to the home network
   from a worker, also after "Allow".
5. **The question about local servers.** A gate gets it, a door is not needed.

   | What the learner does | What the gate says |
   |---|---|
   | "Allow" | the models of the server |
   | "Block" | `permission-denied`, and nothing was sent |
   | closes the question | `unreachable`, and the next try asks again |
   | the local server is off | `unreachable`, and Chrome never asks |

   While the question is open, the request waits, so a short time limit would
   answer before the learner does. The last two rows look the same to a page: the
   permission reads `prompt` in both. The gate therefore never says
   `permission-needed`. An https name that leads to a home address gets the
   question for the home network, and works after "Allow", with a key.
   Firefox 154 asks for a gate and for a door too, and works after "Allow".

6. **Real questions through a gate and a door.** With the chat adapter, and the
   fake providers of `tests/support/fake-providers/run.ts` on this computer. Both
   ways, with the policy of the page on, through a gate for a loopback port, a
   door for a loopback port, and a door for `192.168.77.10` and for `nas`. Each
   one answered a question, streamed an answer in three pieces, gave strict JSON,
   stopped a question that was still waiting within 2 ms, and answered the next
   one after that. A server that refuses because it wants a key gives
   `needs-key`, because these four had none. A gate with a wrong key said
   `key-rejected`, forgot it, and sent nothing until it got the good one.

   One thing does not hold yet: the adapter reads the list of models for at most
   8 seconds. A learner who thinks longer than that about the question of the
   browser reads `unreachable`. After "Allow" the next check works.

A key that was kept in one gate was there in the next one for the same address,
was not given to a gate for another address, and was gone after `forget`.

Not checked, and why:

- **Safari.** Not available on this workstation.
- **A real home network, and a real address of a private network such as
  100.64.0.0/10.** Both were stood in for by the override above.
- **A door in Firefox to plain http in the home network.** Firefox refuses it as
  mixed content, so the app says `not-supported` there.
