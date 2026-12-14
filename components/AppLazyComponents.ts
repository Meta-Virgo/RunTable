import { lazyWithRetry } from "../utils/lazyWithRetry";

export const Home = lazyWithRetry(() =>
  import("./Home").then((module) => ({ default: module.Home }))
);

export const Sidebar = lazyWithRetry(() =>
  import("./Sidebar").then((module) => ({ default: module.Sidebar }))
);

export const ChatArea = lazyWithRetry(() =>
  import("./ChatArea").then((module) => ({ default: module.ChatArea }))
);

export const Dashboard = lazyWithRetry(() =>
  import("./Dashboard").then((module) => ({ default: module.Dashboard }))
);

export const MusicPlayer = lazyWithRetry(() =>
  import("./MusicPlayer").then((module) => ({ default: module.MusicPlayer }))
);

export const RoomTools = lazyWithRetry(() =>
  import("./RoomTools").then((module) => ({ default: module.RoomTools }))
);

export const RoomSceneView = lazyWithRetry(() =>
  import("./RoomSceneView").then((module) => ({
    default: module.RoomSceneView,
  }))
);

export const ModuleModal = lazyWithRetry(() =>
  import("./modals/ModuleModal").then((module) => ({
    default: module.ModuleModal,
  }))
);

export const CharacterModal = lazyWithRetry(() =>
  import("./modals/CharacterModal").then((module) => ({
    default: module.CharacterModal,
  }))
);

export const StatusModal = lazyWithRetry(() =>
  import("./modals/StatusModal").then((module) => ({
    default: module.StatusModal,
  }))
);

export const StoryModal = lazyWithRetry(() =>
  import("./modals/StoryModal").then((module) => ({ default: module.StoryModal }))
);

export const ConclusionModal = lazyWithRetry(() =>
  import("./modals/ConclusionModal").then((module) => ({
    default: module.ConclusionModal,
  }))
);

export const VoiceRoomShell = lazyWithRetry(() =>
  import("./voice/VoiceRoomShell").then((module) => ({
    default: module.VoiceRoomShell,
  }))
);
