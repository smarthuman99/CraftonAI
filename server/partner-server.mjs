import { lstatSync, unlinkSync } from "node:fs";
import { createSupabaseAdmin } from "./lib/supabaseAdmin.mjs";
import { livePartnerApi, createPartnerServer } from "./lib/partnerHttp.mjs";
import { publicOrigin } from "./lib/partnerWorkspace.mjs";
const origin = publicOrigin();
if (!origin) throw Error("Set PARTNER_PUBLIC_ORIGIN to a separate HTTPS origin before starting the partner service.");
const server = createPartnerServer({ api: livePartnerApi(createSupabaseAdmin()), origin });
const socket = process.env.PARTNER_SOCKET;
if (socket) {
  // This path is inside the private runtime directory owned by the systemd service.
  if (lstatSync(socket, { throwIfNoEntry: false })?.isSocket()) unlinkSync(socket);
  server.listen(socket);
} else {
  server.listen(Number(process.env.PARTNER_PORT || 8791), "127.0.0.1");
}
