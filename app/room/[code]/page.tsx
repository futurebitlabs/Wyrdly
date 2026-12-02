import { Suspense } from "react";
import { HomeButton } from "@/components/HomeButton";
import { RoomClient } from "@/components/RoomClient";
import { SnakewordClient } from "@/components/SnakewordClient";
import { createServiceClient } from "@/lib/supabase/server";

async function RoomPageInner({ params, searchParams }: PageProps<"/room/[code]">) {
  const { code: rawCode } = await params;
  const code = rawCode.toUpperCase();
  const query = await searchParams;
  const solo = query.solo === "1";
  const daily = query.daily === "1";
  const inviteId = typeof query.invite === "string" ? query.invite : undefined;

  const supabase = createServiceClient();
  const { data: room } = await supabase
    .from("rooms")
    .select("game_type")
    .eq("code", code)
    .maybeSingle();

  if (!room) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-background px-4 text-foreground">
        <p className="text-sm text-foreground/70">Game {code} not found.</p>
        <HomeButton />
      </div>
    );
  }

  if (room.game_type === "snakeword") {
    return <SnakewordClient code={code} solo={solo} daily={daily} inviteId={inviteId} />;
  }
  return <RoomClient code={code} solo={solo} daily={daily} inviteId={inviteId} />;
}

export default function RoomPage(props: PageProps<"/room/[code]">) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center bg-background text-foreground">
          Loading…
        </div>
      }
    >
      <RoomPageInner {...props} />
    </Suspense>
  );
}
