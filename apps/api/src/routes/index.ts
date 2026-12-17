import { Hono } from "hono";
import type { AppContext } from "../types";
import { assetsRoutes } from "./api/assets";
import { authRoutes } from "./api/auth";
import { chatsRoutes } from "./api/chats";
import { friendsRoutes } from "./api/friends";
import { healthRoutes } from "./api/health";
import { invitesRoutes } from "./api/invites";
import { meRoutes } from "./api/me";
import { notifsRoutes } from "./api/notifs";
import { uploadsRoutes } from "./api/uploads";
import { usersRoutes } from "./api/users";
import { wsRoutes } from "./ws";

export const routes = new Hono<AppContext>();

routes.route("/api", healthRoutes);
routes.route("/api", authRoutes);
routes.route("/api", meRoutes);
routes.route("/api", uploadsRoutes);
routes.route("/api", invitesRoutes);
routes.route("/api", notifsRoutes);
routes.route("/api", usersRoutes);
routes.route("/api", friendsRoutes);
routes.route("/api", chatsRoutes);
routes.route("/", assetsRoutes);
routes.route("/", wsRoutes);
