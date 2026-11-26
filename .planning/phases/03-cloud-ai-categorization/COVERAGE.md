# API Coverage — LLM provider APIs (Anthropic, OpenAI, OpenAI-compatible)

> Full coverage by default. Opt-outs are explicit, reasoned decisions. Each provider surface is decided on its own.

## Anthropic API

| capability | decision | reason |
|---|---|---|
| anthropic.messages.create | INTEGRATE | |
| anthropic.messages.structured-output | INTEGRATE | |
| anthropic.messages.thinking-and-effort-controls | INTEGRATE | |
| anthropic.usage-reporting | INTEGRATE | |
| anthropic.errors-and-retry-after | INTEGRATE | |
| anthropic.messages.streaming | OPT-OUT | nothing is shown until a whole batch validates, and native HTTP does not stream |
| anthropic.messages.tool-use | OPT-OUT | no tools by design, to contain prompt injection (D-17) |
| anthropic.messages.vision-and-documents | OPT-OUT | only title, link and country are sent (D-10) |
| anthropic.messages.prompt-caching | OPT-OUT | the saving per batch is negligible and the prompt is near the minimum cacheable size |
| anthropic.message-batches | OPT-OUT | asynchronous batches do not fit foreground analysis; not needed yet |
| anthropic.count-tokens | OPT-OUT | the booking uses a local estimate to avoid extra requests |
| anthropic.models-list | OPT-OUT | the model is typed or pre-filled with a default (SET-04) |
| anthropic.files | OPT-OUT | no files are sent |
| anthropic.admin-and-usage-api | OPT-OUT | usage is counted from replies in the local ledger; admin keys are not requested |

## OpenAI API

| capability | decision | reason |
|---|---|---|
| openai.responses.create | INTEGRATE | |
| openai.responses.structured-output | INTEGRATE | |
| openai.responses.reasoning-effort | INTEGRATE | |
| openai.responses.store-flag | INTEGRATE | |
| openai.usage-reporting | INTEGRATE | |
| openai.errors-and-retry-after | INTEGRATE | |
| openai.responses.streaming | OPT-OUT | nothing is shown until a whole batch validates, and native HTTP does not stream |
| openai.responses.tools | OPT-OUT | no tools by design, to contain prompt injection (D-17) |
| openai.responses.image-and-audio-input | OPT-OUT | only title, link and country are sent (D-10) |
| openai.responses.retrieve-stored | OPT-OUT | responses are not stored (store false) |
| openai.chat-completions | OPT-OUT | the Responses API is used for the named provider; chat completions is used only for compatible endpoints |
| openai.batch | OPT-OUT | asynchronous batches do not fit foreground analysis; not needed yet |
| openai.embeddings | OPT-OUT | no semantic cache or embedding classifier in this phase |
| openai.models-list | OPT-OUT | the model is typed or pre-filled with a default (SET-04) |
| openai.files-and-fine-tuning | OPT-OUT | no files or training |
| openai.moderation | OPT-OUT | not needed for closed-list category output |
| openai.usage-api | OPT-OUT | usage is counted from replies in the local ledger; admin keys are not requested |

## OpenAI-compatible endpoints

| capability | decision | reason |
|---|---|---|
| compatible.chat-completions.create | INTEGRATE | |
| compatible.response-format-json-schema | INTEGRATE | |
| compatible.response-format-json-object | INTEGRATE | |
| compatible.plain-text-json-reply | INTEGRATE | |
| compatible.usage-reporting | INTEGRATE | |
| compatible.errors-and-retry-after | INTEGRATE | |
| compatible.keyless-access | INTEGRATE | |
| compatible.chat-completions.streaming | OPT-OUT | nothing is shown until a whole batch validates, and native HTTP does not stream |
| compatible.tool-calls | OPT-OUT | no tools by design, to contain prompt injection (D-17) |
| compatible.models-list | OPT-OUT | the model is typed by the user (SET-04) |
| compatible.embeddings | OPT-OUT | no semantic cache or embedding classifier in this phase |
| compatible.reasoning-controls | OPT-OUT | not portable across endpoints; output headroom covers reasoning models |
| compatible.custom-headers | OPT-OUT | not needed yet; only the bearer key is sent |

## Other surfaces

| capability | decision | reason |
|---|---|---|
| google.gemini-api | OPT-OUT | not offered in Phase 3 (D-26); revisit at the privacy review (DIST-03) |
| vercel.ai-gateway | OPT-OUT | a third party the user never chose; model strings are forbidden |
