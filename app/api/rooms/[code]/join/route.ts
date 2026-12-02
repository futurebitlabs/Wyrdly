import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

interface InviteGuessSnapshot {
  attempt_number: number;
  guess: string;
  result: unknown;
}

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/rooms/[code]/join">,
) {
  const { code } = await params;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 24) : "";
  const existingPlayerId =
    typeof body?.playerId === "string" ? body.playerId : null;
  const inviteId =
    typeof body?.inviteId === "string" && body.inviteId.trim() ? body.inviteId.trim() : null;

  const supabase = createServiceClient();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, code, game_type, word_length, max_guesses")
    .eq("code", code.toUpperCase())
    .single();

  if (roomError || !room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  const roomInfo = {
    id: room.id,
    code: room.code,
    gameType: room.game_type,
    wordLength: room.word_length,
    maxGuesses: room.max_guesses,
  };

  let player: { id: string; name: string; is_host: boolean } | null = null;

  if (existingPlayerId) {
    const { data: existingPlayer } = await supabase
      .from("players")
      .select("id, name, is_host")
      .eq("id", existingPlayerId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (existingPlayer) {
      player = existingPlayer;
    }
  }

  if (!player) {
    if (!name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const { data: createdPlayer, error: playerError } = await supabase
      .from("players")
      .insert({ room_id: room.id, name, is_host: false })
      .select("id, name, is_host")
      .single();

    if (playerError || !createdPlayer) {
      console.error("Failed to join room", playerError);
      return NextResponse.json({ error: "Could not join room" }, { status: 500 });
    }
    player = createdPlayer;
  }

  const stateTable = room.game_type === "snakeword" ? "snakeword_state" : "round_state";
  const { data: activeState } = await supabase
    .from(stateTable)
    .select("round_id")
    .eq("room_id", room.id)
    .eq("status", "active")
    .maybeSingle();

  const activeRoundId = (activeState?.round_id as string | undefined) ?? null;

  if (inviteId && activeRoundId) {
    const { data: invite } = await supabase
      .from("round_invites")
      .select("sender_player_id, guesses, hint")
      .eq("id", inviteId)
      .eq("room_id", room.id)
      .eq("round_id", activeRoundId)
      .maybeSingle();

    if (invite && invite.sender_player_id !== player.id) {
      if (room.game_type === "snakeword") {
        const hint = invite.hint as { row?: number; col?: number } | null;
        if (hint && typeof hint.row === "number" && typeof hint.col === "number") {
          const { error: hintInsertError } = await supabase
            .from("snakeword_hints")
            .upsert(
              {
                round_id: activeRoundId,
                player_id: player.id,
                row: hint.row,
                col: hint.col,
              },
              { onConflict: "round_id,player_id", ignoreDuplicates: true },
            );
          if (hintInsertError) {
            console.error("Failed to copy snakeword invite hint", hintInsertError);
          }
        }
      } else {
        const { count } = await supabase
          .from("guesses")
          .select("id", { count: "exact", head: true })
          .eq("round_id", activeRoundId)
          .eq("player_id", player.id);

        const snapshotGuesses = (invite.guesses ?? []) as InviteGuessSnapshot[];
        if ((count ?? 0) === 0 && snapshotGuesses.length > 0) {
          const rows = snapshotGuesses.map((g) => ({
            round_id: activeRoundId,
            room_id: room.id,
            player_id: player.id,
            attempt_number: g.attempt_number,
            guess: g.guess,
            result: g.result,
            is_correct: false,
          }));
          const { error: copyError } = await supabase.from("guesses").insert(rows);
          if (copyError && copyError.code !== "23505") {
            console.error("Failed to copy invite guesses", copyError);
          }
        }

        const hint = invite.hint as { position?: number; letter?: string } | null;
        if (hint && typeof hint.position === "number" && typeof hint.letter === "string") {
          const { error: hintInsertError } = await supabase
            .from("hints")
            .upsert(
              {
                round_id: activeRoundId,
                player_id: player.id,
                position: hint.position,
                letter: hint.letter,
              },
              { onConflict: "round_id,player_id", ignoreDuplicates: true },
            );
          if (hintInsertError) {
            console.error("Failed to copy fivefold invite hint", hintInsertError);
          }
        }
      }
    }
  }

  let hint: { position: number; letter: string } | { row: number; col: number } | null = null;
  if (activeRoundId) {
    if (room.game_type === "snakeword") {
      const { data: hintRow } = await supabase
        .from("snakeword_hints")
        .select("row, col")
        .eq("round_id", activeRoundId)
        .eq("player_id", player.id)
        .maybeSingle();
      hint = hintRow ?? null;
    } else {
      const { data: hintRow } = await supabase
        .from("hints")
        .select("position, letter")
        .eq("round_id", activeRoundId)
        .eq("player_id", player.id)
        .maybeSingle();
      hint = hintRow ?? null;
    }
  }

  return NextResponse.json({
    room: roomInfo,
    player: { id: player.id, name: player.name, isHost: player.is_host },
    hint,
  });
}
