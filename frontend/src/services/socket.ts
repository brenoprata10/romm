import { io } from "socket.io-client";
import { isRommateDesktop } from "@/services/desktopServer";

export default io({
  path: "/ws/socket.io/",
  // The desktop HTTP proxy carries the login cookie but cannot upgrade connections.
  transports: isRommateDesktop() ? ["polling"] : ["websocket", "polling"],
  autoConnect: false,
});
