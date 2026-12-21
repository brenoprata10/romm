import { io } from "socket.io-client";
import {
  getRommProxyOrigin,
  isRommateDesktop,
} from "@/services/desktopServer";

export default io(getRommProxyOrigin(), {
  path: "/ws/socket.io/",
  // The desktop proxy tunnels WebSockets; polling sessions can land on a
  // different RomM worker and be rejected as invalid.
  transports: isRommateDesktop() ? ["websocket"] : ["websocket", "polling"],
  autoConnect: false,
});
