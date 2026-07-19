# Claude Usage — Stream Deck plugin

Shows your Claude Code usage as a live 4-key strip on an Elgato Stream Deck:

- **5-hour limit** — progress through the current session block, with time until it resets
- **Weekly · all models** — your trailing 7-day spend, either tracked against a budget you set (Subscription mode) or shown plain (Pay-as-you-go mode)

Data comes from [`ccusage`](https://github.com/ryoppippi/ccusage), which reads Claude Code's own local usage logs — nothing is sent anywhere.

![preview](docs/preview.png)

## Install

1. Grab the latest `com.oakley.claudeusage.streamDeckPlugin` from [Releases](../../releases).
2. Double-click it — Stream Deck installs it automatically.
3. Drag the **Claude Usage** action onto 4 adjacent keys in a row (any order/columns — they're auto-sorted). It renders as one continuous strip across all 4.
4. Open the property inspector (pencil/edit icon) on any of the 4 keys to set Subscription vs. Pay-as-you-go mode and your weekly budget. Settings are shared across all 4 keys.

## Requirements

- Windows (the bundled image renderer is a native Windows build — see [Building](#building) if you need macOS)
- [Node.js](https://nodejs.org/) installed system-wide (the plugin shells out to `npx ccusage`)
- Claude Code used locally, so `ccusage` has logs to read

## Notes on the numbers

- **5-hour limit** is a real, exact measurement — it's the same 5-hour rolling window Claude's own rate limits use, read directly from `ccusage blocks --active`.
- **Weekly** is *not* tied to Anthropic's real weekly reset boundary — that isn't exposed by any public API or CLI. It's your actual trailing 7-day spend (real data) against a budget number you choose (not an official figure). The Pro/Max preset dollar amounts in the settings panel are rough estimates, not confirmed by Anthropic.

## Building from source

```sh
cd com.oakley.claudeusage.sdPlugin
npm install --omit=dev
```

Then either:

- Copy the folder into `%APPDATA%\Elgato\StreamDeck\Plugins\` and restart Stream Deck, or
- Package it: `npx @elgato/cli@latest pack com.oakley.claudeusage.sdPlugin`

`@napi-rs/canvas` installs a prebuilt native binary for whatever OS you run `npm install` on — pack on the OS you're targeting.

## License

MIT
