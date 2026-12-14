import { io } from "socket.io-client";
import { getRommTarget } from "@/services/desktopServer";

export default io(getRommTarget() ?? "/", {
  path: "/ws/socket.io/",
  transports: ["websocket", "polling"],
  autoConnect: false,
});
