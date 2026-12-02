import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/rooms/[code]/invites">,
) {
  const { code } = await params;
  const body = await request.json().catch(() => null);
  const playerId = typeof body?.playerId === "string" ? body.playerId : null;

  if (!playerId) {
    return NextResponse.json({ error: "playerId is required" }, { status: 400 });
  }

  const supabase = createServiceClient();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, game_type")
    .eq("code", code.toUpperCase())
    .single();

  if (roomError || !room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  const stateTable = room.game_type === "snakeword" ? "snakeword_state" : "round_state";

  const [{ data: player, error: playerError }, { data: activeState }] = await Promise.all([
    supabase.from("players").select("id").eq("id", playerId).eq("room_id", room.id).maybeSingle(),
    supabase
      .from(stateTable)
      .select("round_id")
      .eq("room_id", room.id)
      .eq("status", "active")
      .maybeSingle(),
  ]);

  if (playerError || !player) {
    return NextResponse.json({ error: "Player not found in room" }, { status: 404 });
  }

  if (!activeState) {
    return NextResponse.json({ error: "No active round to share" }, { status: 409 });
  }

  const roundId = activeState.round_id as string;

  let guessesPayload: { attempt_number: number; guess: string; result: unknown }[] = [];
  let hintPayload: { position: number; letter: string } | { row: number; col: number } | null = null;

  if (room.game_type === "snakeword") {
    const { data: hintRow } = await supabase
      .from("snakeword_hints")
      .select("row, col")
      .eq("round_id", roundId)
      .eq("player_id", playerId)
      .maybeSingle();
    hintPayload = hintRow ?? null;
  } else {
    const [{ data: guessRows }, { data: hintRow }] = await Promise.all([
      supabase
        .from("guesses")
        .select("attempt_number, guess, result")
        .eq("round_id", roundId)
        .eq("player_id", playerId)
        .order("attempt_number", { ascending: true }),
      supabase
        .from("hints")
        .select("position, letter")
        .eq("round_id", roundId)
        .eq("player_id", playerId)
        .maybeSingle(),
    ]);
    guessesPayload = guessRows ?? [];
    hintPayload = hintRow ?? null;
  }

  const { data: invite, error: inviteError } = await supabase
    .from("round_invites")
    .insert({
      room_id: room.id,
      round_id: roundId,
      game_type: room.game_type,
      sender_player_id: playerId,
      guesses: guessesPayload,
      hint: hintPayload,
    })
    .select("id")
    .single();

  if (inviteError || !invite) {
    console.error("Failed to create invite", inviteError);
    return NextResponse.json({ error: "Could not create invite" }, { status: 500 });
  }

  return NextResponse.json({ inviteId: invite.id as string });
}
