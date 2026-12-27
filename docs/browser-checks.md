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
computer. No real provider was asked by the browser, and the keys were invented.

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

   A learner may take their time with the question of the browser. "Allow" after
   11 seconds gave the list of models.

7. **The adapter for Anthropic.** `api.anthropic.com` led to the fake Messages
   server of `tests/support/fake-providers/run.ts`. Through the whole layer:
   connection, gate, key, question. A wrong key gave `key-rejected`, the good one
   the whole list of models. A question was answered, streamed in three pieces and
   gave strict JSON. "Stop" ended one within 1 ms. An empty account, an unknown
   model and a text that is too long each gave their own problem. The only headers
   of ours were the key, the version and the one that lets a page in. The same
   adapter was also run from Node against real Claude models, at the address of
   OpenRouter that answers this protocol (`scripts/ai/live-check.ts`).

8. **The model of the browser, for real.** Gemini Nano in Chrome 159, on the
   processor graphics of this workstation. A question before the download gave
   `not-installed` and downloaded nothing. A tap started the download, with
   progress, and `abort` stopped it. Once the model was there it answered in 2 to
   8 seconds, streamed, gave JSON that fits its schema, stopped 1 ms after the
   signal, and was cut at the limit. Two questions at once ran one after the
   other. A Turkish question gave `no-language` and never reached the model.

   Chrome starts the download without a tap when the page had one at any time
   before. So the adapter itself asks whether a tap is going on.

   Then the way of a learner, with real clicks in the production build: "Choose a
   model" in Settings, "This browser", "Download it", 13 minutes with progress, and
   the browser was the tutor. It answered questions about a German and a Spanish
   word. For a Turkish word the app said that this model is not made for the
   language, and led to Settings. The model also made mistakes: it called words in
   "-chen" masculine. A guard stopped that answer, because "-chen" was no form that
   it had been told.

A key that was kept in one gate was there in the next one for the same address,
was not given to a gate for another address, and was gone after `forget`.

Not checked, and why:

- **Safari.** Not available on this workstation.
- **The model of Edge.** Not available either. The adapter only knows its name.
- **A real home network, and a real address of a private network such as
  100.64.0.0/10.** Both were stood in for by the override above.
- **A door in Firefox to plain http in the home network.** Firefox refuses it as
  mixed content, so the app says `not-supported` there.
