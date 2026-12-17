import { io } from "socket.io-client";
import {
  getRommProxyOrigin,
  isRommateDesktop,
} from "@/services/desktopServer";

export default io(getRommProxyOrigin(), {
  path: "/ws/socket.io/",
  // The desktop HTTP proxy carries the login cookie but cannot upgrade connections.
  transports: isRommateDesktop() ? ["polling"] : ["websocket", "polling"],
  autoConnect: false,
});
