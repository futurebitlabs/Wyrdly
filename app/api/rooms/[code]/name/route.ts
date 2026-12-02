import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/rooms/[code]/name">,
) {
  const { code } = await params;
  const body = await request.json().catch(() => null);
  const playerId = typeof body?.playerId === "string" ? body.playerId : null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 24) : "";

  if (!playerId) {
    return NextResponse.json({ error: "playerId is required" }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const supabase = createServiceClient();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id")
    .eq("code", code.toUpperCase())
    .single();

  if (roomError || !room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  const { data: updated, error: updateError } = await supabase
    .from("players")
    .update({ name })
    .eq("id", playerId)
    .eq("room_id", room.id)
    .select("id, name, is_host")
    .maybeSingle();

  if (updateError) {
    console.error("Failed to update player name", updateError);
    return NextResponse.json({ error: "Could not update name" }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ error: "Player not found in room" }, { status: 404 });
  }

  return NextResponse.json({
    player: { id: updated.id, name: updated.name, isHost: updated.is_host },
  });
}
