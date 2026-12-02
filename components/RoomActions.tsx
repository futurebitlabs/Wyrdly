"use client";

import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/postJson";
import { savePlayer } from "@/lib/storage";
import type { PlayerInfo } from "@/lib/types";

export function PlayerNameControl({
  code,
  player,
  onRenamed,
  onError,
}: {
  code: string;
  player: PlayerInfo;
  onRenamed: (player: PlayerInfo) => void;
  onError: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(player.name);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim().slice(0, 24);
    if (!trimmed) return;
    if (trimmed === player.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const data = await postJson<{ player: PlayerInfo }>(`/api/rooms/${code}/name`, {
        playerId: player.id,
        name: trimmed,
      });
      savePlayer(code, { playerId: data.player.id, name: data.player.name });
      onRenamed(data.player);
      setEditing(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not update name");
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <form onSubmit={handleSave} className="flex items-center gap-1.5">
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={24}
          placeholder="Your name"
          className="w-28 rounded border border-foreground/20 bg-transparent px-2 py-0.5 text-xs text-foreground outline-none focus:border-foreground/50"
        />
        <button
          type="submit"
          disabled={saving || !draft.trim()}
          className="rounded bg-foreground px-2 py-0.5 text-xs font-medium text-background disabled:opacity-50"
        >
          {saving ? "…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(player.name);
            setEditing(false);
          }}
          className="text-xs text-foreground/50 hover:text-foreground"
        >
          Cancel
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(player.name);
        setEditing(true);
      }}
      title="Edit your name"
      className="flex items-center gap-1 rounded-full border border-foreground/15 px-2.5 py-1 text-xs font-medium text-foreground/80 transition-colors hover:border-foreground/30 hover:text-foreground"
    >
      <span>{player.name}</span>
      <span className="text-[10px] text-foreground/45">Edit</span>
    </button>
  );
}

// Clipboard writes can be denied even in a secure context (iframe permissions
// policy, browser settings) and are unavailable over plain-http LAN access on
// mobile. Try the async API first, then the legacy selection-based path, and
// let the caller show the raw link when both are blocked.
const CLIPBOARD_TIMEOUT_MS = 1500;

async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      // Some browsers leave writeText pending behind a permission prompt, so
      // don't let a blocked clipboard hold up the share dialog.
      const write = navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      );
      const timedOut = new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(false), CLIPBOARD_TIMEOUT_MS);
      });
      if (await Promise.race([write, timedOut])) return true;
    } catch {
      // Fall through to the legacy path below.
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export function InviteHelpButton({
  code,
  playerId,
  onBanner,
  disabled = false,
}: {
  code: string;
  playerId: string;
  onBanner: (message: string) => void;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!inviteUrl) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inviteUrl]);

  function closeInvite() {
    setInviteUrl(null);
    setCopied(false);
  }

  async function handleInvite() {
    if (pending || disabled) return;
    setPending(true);
    try {
      const data = await postJson<{ inviteId: string }>(`/api/rooms/${code}/invites`, {
        playerId,
      });
      const url = `${window.location.origin}/room/${code}?invite=${encodeURIComponent(data.inviteId)}`;

      if (typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: "Help me solve this Wyrdly game!",
            text: "Join my game from this exact point and compete to solve it:",
            url,
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          // Fall through to copy/manual fallback if share isn't usable here.
        }
      }

      const didCopy = await copyToClipboard(url);
      setCopied(didCopy);
      setInviteUrl(url);
    } catch (err) {
      onBanner(err instanceof Error ? err.message : "Could not create invite link");
    } finally {
      setPending(false);
    }
  }

  async function retryCopy() {
    if (!inviteUrl) return;
    const didCopy = await copyToClipboard(inviteUrl);
    setCopied(didCopy);
    inputRef.current?.focus();
    inputRef.current?.select();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInvite}
        disabled={pending || disabled}
        className="rounded-full border border-foreground/20 px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/40 disabled:opacity-50"
      >
        {pending ? "Creating link…" : "Invite help"}
      </button>

      {inviteUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          onClick={closeInvite}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-link-title"
            className="w-full max-w-sm space-y-3 rounded-xl border border-foreground/15 bg-background p-4 text-foreground shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 id="invite-link-title" className="text-sm font-semibold">
                Invite link ready
              </h2>
              <p className="mt-1 text-xs text-foreground/60">
                Anyone who opens this link starts from your board and joins this round.
              </p>
            </div>
            <input
              ref={inputRef}
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-md border border-foreground/15 bg-foreground/5 px-2 py-1.5 font-mono text-xs text-foreground outline-none"
            />
            <p
              className={`text-xs ${copied ? "text-emerald-600" : "text-amber-600"}`}
            >
              {copied
                ? "Link copied to clipboard."
                : "Automatic copy is blocked in this browser — select the link above and copy it manually."}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={retryCopy}
                className="rounded-md border border-foreground/20 px-3 py-1.5 text-xs font-medium text-foreground"
              >
                Copy link
              </button>
              <button
                type="button"
                onClick={closeInvite}
                className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
