# Fork Chat — VS Code Extension

Fork any GitHub Copilot conversation at any point to branch off into a new direction without polluting the original thread.

## Why

**Keeping important conversations clean.** When working with GitHub Copilot, you often build up a main conversation thread where you've shared valuable context about your project — architecture decisions, preferences, constraints. At some point you want to ask a tangential question: "How does this library handle X?" or "What changed in that last refactor?" These are worth asking, but they dilute the focused conversation you've built. Forking lets you branch off, ask your side questions freely, and return to the original thread exactly as you left it.

**Parallel experimentation.** When you want a coding agent to tackle a task, you don't always want to commit to a single approach. Forking lets you spin up multiple conversations from the same starting point — try different prompts, different models, or different strategies — and run them in parallel. Compare the results and pick the best one, without any of the experiments affecting each other.

## How It Works

1. Open the Command Palette (`Cmd+Shift+P`)
2. Run **"Chat: Fork Conversation from Here"**
3. Pick which message to fork from (most recent shown first)
4. The forked conversation appears in your sessions list, titled `Fork N: <title>`

Under the hood, the extension orchestrates VS Code's built-in chat Export and Import commands:

1. Exports the current conversation to a temporary JSON file (using `workbench.action.chat.export`)
2. Reads the exported data and presents each message in a QuickPick
3. Slices the conversation up to the selected message
4. Generates fresh internal IDs so the fork is fully independent from the original
5. Adds session metadata (`sessionId`, `creationDate`, `customTitle`) so VS Code treats the fork as a regular session that persists in your history
6. Imports the forked data back via `workbench.action.chat.import`, which creates a new session in the sidebar

Fork counters are tracked per workspace — forking the same conversation multiple times produces `Fork 1:`, `Fork 2:`, etc.

The full conversation state is preserved in the fork — tool calls, tool results, thinking blocks, inline references, and all message content. The forked conversation is an exact copy of the original up to the selected message.

## Limitations

- **Session persistence.** Forked sessions are created through VS Code's import command, which doesn't fully register them with the internal persistence layer. VS Code's session storage requires writing to both a file on disk and an index in an internal SQLite database — the import command only handles the in-memory model, not the storage index. In practice this means:
  - Deleting a forked conversation from the sessions list requires a window reload to take effect
  - Forked sessions may not survive a VS Code restart depending on shutdown timing
  - This is a gap in VS Code's import API, not something an extension can work around

- **Title mismatch.** VS Code generates conversation titles via an LLM call after the first message, but the Export API doesn't include this generated title. The fork title falls back to the first message text instead.

- **No per-message button.** Ideally, a fork icon would sit right on each message in the chat UI (like the thumbs up/down buttons). That requires changes to VS Code core, which this extension can't do. Extensions don't have access to the chat message footer menu.

## Looking Forward

The right long-term solution is for VS Code to natively integrate a forking mechanism directly into the chat UI — a one-click fork button on every message, with full access to the session title, internal persistence APIs, and proper session lifecycle management. This extension is a bridge that covers the need today using only public commands and the filesystem. It works well enough to unlock the workflow of branching conversations and parallel experimentation until native support arrives.

Specifically, what VS Code would need to expose for a complete extension-based solution:
- A "create session from data" API that properly registers the session with the storage layer
- Access to the LLM-generated session title from the Export API
- The ability to add actions to the chat message footer menu from an extension
