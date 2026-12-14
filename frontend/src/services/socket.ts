import { io } from "socket.io-client";

export default io(localStorage.getItem("settings.rommTarget") ?? "/", {
  path: "/ws/socket.io/",
  transports: ["websocket", "polling"],
  autoConnect: false,
});
