import * as vscode from 'vscode';
import * as crypto from 'crypto';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

interface ChatRequest {
	requestId: string;
	responseId?: string;
	message: string | { text?: string };
	response?: unknown[];
	[key: string]: unknown;
}

interface ChatExport {
	requests: ChatRequest[];
	responderUsername?: string;
	initialLocation?: string;
	sessionId?: string;
	creationDate?: number;
	customTitle?: string;
	version?: number;
	[key: string]: unknown;
}

export function activate(context: vscode.ExtensionContext) {
	// Track fork counts per original session, scoped to this workspace
	const forkCounts = context.workspaceState;

	const disposable = vscode.commands.registerCommand('fork-chat.forkFromHere', async () => {
		// 1. Export current chat to a temp file
		const tmpDir = os.tmpdir();
		const exportPath = vscode.Uri.file(path.join(tmpDir, `chat-export-${Date.now()}.json`));

		await vscode.commands.executeCommand('workbench.action.chat.export', exportPath);

		// Check the file was actually written
		if (!fs.existsSync(exportPath.fsPath)) {
			vscode.window.showErrorMessage('No active chat to fork. Open a chat conversation first.');
			return;
		}

		// 2. Read and parse the exported data
		const raw = fs.readFileSync(exportPath.fsPath, 'utf-8');
		let data: ChatExport;
		try {
			data = JSON.parse(raw);
		} catch {
			vscode.window.showErrorMessage('Failed to parse chat export.');
			cleanup(exportPath.fsPath);
			return;
		}

		const requests = data.requests;
		if (!requests || requests.length === 0) {
			vscode.window.showErrorMessage('No messages in this conversation to fork.');
			cleanup(exportPath.fsPath);
			return;
		}

		// 3. Show QuickPick for the user to choose a cutoff point
		const items = requests.map((req, i) => {
			const msg = req.message;
			let text: string;
			if (typeof msg === 'string') {
				text = msg;
			} else {
				text = msg?.text ?? '(no text)';
			}
			if (text.length > 120) {
				text = text.substring(0, 120) + '...';
			}
			return {
				label: `Message ${i + 1}`,
				description: text,
				index: i,
			};
		});

		const picked = await vscode.window.showQuickPick(items.reverse(), {
			placeHolder: 'Fork up to which message? (includes the response)',
			title: 'Fork Conversation',
		});

		if (!picked) {
			cleanup(exportPath.fsPath);
			return;
		}

		// 4. Slice requests and generate fresh IDs so the forked session
		// doesn't share internal model IDs with the original.
		const forkedRequests = requests.slice(0, picked.index + 1).map(req => ({
			...req,
			requestId: `request_${crypto.randomUUID()}`,
			responseId: req.responseId ? `response_${crypto.randomUUID()}` : undefined,
		}));

		// 5. Build a full serializable session so the ChatModel doesn't mark
		// it as "imported" (which would hide it from the sessions list).
		// The export only produces IExportableChatData (no sessionId/creationDate),
		// so we add the missing fields here.
		// Increment the fork counter for this conversation.
		// Use the original sessionId if available, otherwise fall back to the
		// first request's text as a stable key.
		const originKey = `forkCount:${data.sessionId ?? getTitle(data)}`;
		const forkNumber = (forkCounts.get<number>(originKey) ?? 0) + 1;
		await forkCounts.update(originKey, forkNumber);

		const forkedData: ChatExport = {
			...data,
			version: 3,
			sessionId: crypto.randomUUID(),
			creationDate: Date.now(),
			customTitle: `Fork ${forkNumber}: ${getTitle(data)}`,
			requests: forkedRequests,
		};

		// 6. Write the forked data and import it
		const forkPath = path.join(tmpDir, `chat-fork-${Date.now()}.json`);
		fs.writeFileSync(forkPath, JSON.stringify(forkedData, null, 2));

		// Pass inputPath as a URI directly to the import command.
		// Using the two-arg form to avoid URI marshaling issues with nested objects.
		const forkUri = vscode.Uri.file(forkPath);
		await vscode.commands.executeCommand('workbench.action.chat.import', {
			inputPath: forkUri,
			target: 'chatViewPane',
		});

		// 7. Cleanup
		cleanup(exportPath.fsPath);
		cleanup(forkPath);

		vscode.window.showInformationMessage('Forked conversation created.');
	});

	context.subscriptions.push(disposable);
}

/** Extract a readable title from the chat data. */
function getTitle(data: ChatExport): string {
	if (data.customTitle) {
		return data.customTitle;
	}
	const firstReq = data.requests?.[0];
	if (firstReq) {
		const msg = firstReq.message;
		const text = typeof msg === 'string' ? msg : msg?.text ?? '';
		if (text.length > 50) {
			return text.substring(0, 50) + '...';
		}
		return text || 'Chat';
	}
	return 'Chat';
}

function cleanup(filePath: string) {
	try {
		fs.unlinkSync(filePath);
	} catch {
		// Ignore cleanup errors
	}
}

export function deactivate() {}
