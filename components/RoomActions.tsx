"use client";

import { useState } from "react";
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
          // Fall through to clipboard copy if share isn't usable in this browser context.
        }
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        onBanner("Invite link copied! Anyone who joins from it gets your board.");
      } else {
        onBanner(`Share this link: ${url}`);
      }
    } catch (err) {
      onBanner(err instanceof Error ? err.message : "Could not create invite link");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleInvite}
      disabled={pending || disabled}
      className="rounded-full border border-foreground/20 px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/40 disabled:opacity-50"
    >
      {pending ? "Creating link…" : "Invite help"}
    </button>
  );
}
