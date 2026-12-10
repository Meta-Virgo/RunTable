import React, { useEffect, useRef, useState } from "react";
import {
  Columns,
  Edit2,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquare,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import type { ModuleInfo } from "../types";
import type {
  VoiceConnectionStatus,
  VoiceMode,
} from "../hooks/roomSessionModel";
import { Button, cn } from "./UI";

const LocalMusicVolumeControl: React.FC<{
  volume: number;
  onVolumeChange: (volume: number) => void;
}> = ({ volume, onVolumeChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const Icon = volume === 0 ? VolumeX : Volume2;
  const volumePercent = Math.round(volume * 100);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        title="本地音量"
        aria-label="本地音量"
        aria-expanded={isOpen}
        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
          isOpen
            ? "border-dicecho-primary/45 bg-dicecho-primary/15 text-white"
            : "border-transparent text-dicecho-muted hover:border-dicecho-border/45 hover:bg-dicecho-raised/65 hover:text-white"
        }`}
      >
        <Icon size={16} />
      </button>

      {isOpen && (
        <div className="absolute right-11 top-1/2 z-40 flex h-9 -translate-y-1/2 items-center rounded-lg border border-dicecho-border/50 bg-dicecho-panel/95 px-2.5 shadow-lg">
          <input
            type="range"
            min={0}
            max={100}
            value={volumePercent}
            onChange={(event) =>
              onVolumeChange(Number(event.target.value) / 100)
            }
            aria-label="本地背景音乐音量"
            className="h-1 w-32 cursor-pointer appearance-none rounded-full bg-dicecho-raised accent-dicecho-primary"
          />
        </div>
      )}
    </div>
  );
};

const VOICE_STATUS_TEXT: Record<VoiceConnectionStatus, string> = {
  idle: "",
  "requesting-token": "正在检查麦克风并获取语音凭证",
  connecting: "正在连接语音房间",
  connected: "语音已连接",
  disconnected: "语音连接已断开",
  error: "语音连接失败",
};

interface RoomHeaderProps {
  moduleInfo: ModuleInfo;
  isKP: boolean;
  isMobile: boolean;
  view: string;
  isDesktopSplitActive: boolean;
  roomType: "text" | "voice";
  voiceConnectionStatus: VoiceConnectionStatus;
  voiceMode: VoiceMode;
  voiceNotice: string | null;
  voiceError: string | null;
  localMusicVolume: number;
  characterCount: number;
  onOpenSidebar: () => void;
  onOpenModuleModal: () => void;
  onSelectSplitView: () => void;
  onSelectChatView: () => void;
  onSelectSceneView: () => void;
  onToggleView: (target: "setup" | "tools") => void;
  onLocalMusicVolumeChange: (volume: number) => void;
  onRetryVoiceMicrophone: () => void;
  onLeaveRoom: () => void;
}

export const RoomHeader: React.FC<RoomHeaderProps> = ({
  moduleInfo,
  isKP,
  isMobile,
  view,
  isDesktopSplitActive,
  roomType,
  voiceConnectionStatus,
  voiceMode,
  voiceNotice,
  voiceError,
  localMusicVolume,
  characterCount,
  onOpenSidebar,
  onOpenModuleModal,
  onSelectSplitView,
  onSelectChatView,
  onSelectSceneView,
  onToggleView,
  onLocalMusicVolumeChange,
  onRetryVoiceMicrophone,
  onLeaveRoom,
}) => {
  const voiceStatusClass =
    voiceConnectionStatus === "connected"
      ? "bg-emerald-500"
      : voiceConnectionStatus === "error" ||
          voiceConnectionStatus === "disconnected"
        ? "bg-rose-500"
        : "bg-amber-400 animate-pulse";

  return (
    <>
      <header className="h-16 shrink-0 pt-safe flex items-center justify-between px-4 md:px-8 border-b border-dicecho-border/40 bg-dicecho-panel/85 backdrop-blur-sm sticky top-0 z-20 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="打开侧边栏"
            className="p-2 -ml-2 text-slate-400 hover:text-white md:hidden"
          >
            <Menu size={24} />
          </button>
          <button
            type="button"
            onClick={isKP ? onOpenModuleModal : undefined}
            disabled={!isKP}
            className={`group flex min-w-0 flex-col justify-center rounded-lg px-2 py-1.5 text-left transition-colors ${
              isKP ? "cursor-pointer" : "cursor-default"
            }`}
            title={isKP ? "编辑房间信息" : undefined}
          >
            <span className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-white font-bold text-lg md:text-xl tracking-tight">
                {moduleInfo.title || "未命名模组"}
              </h1>
              {isKP && (
                <Edit2
                  size={14}
                  className="shrink-0 text-dicecho-muted opacity-70 transition-colors group-hover:text-dicecho-primary group-hover:opacity-100"
                />
              )}
            </span>
            <p className="text-xs text-dicecho-muted truncate max-w-[150px] md:max-w-md mt-1">
              {moduleInfo.description || "暂无描述"}
            </p>
          </button>
        </div>

        <div className="hidden xl:flex items-center rounded-lg border border-dicecho-border/55 bg-dicecho-bg/65 p-0.5 text-xs">
          <button
            type="button"
            onClick={onSelectSplitView}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors",
              isDesktopSplitActive
                ? "bg-dicecho-primary text-white"
                : "text-dicecho-muted hover:text-white"
            )}
          >
            <Columns size={13} />
            双栏分屏
          </button>
          <button
            type="button"
            onClick={onSelectChatView}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors",
              view === "main" && !isDesktopSplitActive
                ? "bg-dicecho-primary text-white"
                : "text-dicecho-muted hover:text-white"
            )}
          >
            <MessageSquare size={13} />
            纯聊天日志
          </button>
          <button
            type="button"
            onClick={onSelectSceneView}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors",
              view === "scene"
                ? "bg-dicecho-primary text-white"
                : "text-dicecho-muted hover:text-white"
            )}
          >
            <MapIcon size={13} />
            战术桌布
          </button>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2">
          <button
            type="button"
            onClick={() => onToggleView("setup")}
            className={cn(
              "hidden lg:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              view === "setup"
                ? "border-dicecho-primary/60 bg-dicecho-primary/20 text-white"
                : "border-dicecho-border/55 bg-dicecho-card/60 text-dicecho-muted hover:border-dicecho-primary/45 hover:text-white"
            )}
          >
            <Users size={13} />
            角色档案
            {characterCount > 0 && (
              <span className="rounded-full bg-dicecho-bg/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                {characterCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onToggleView("tools")}
            className={cn(
              "hidden lg:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
              view === "tools"
                ? "border-dicecho-primary/60 bg-dicecho-primary/20 text-white"
                : "border-dicecho-border/55 bg-dicecho-card/60 text-dicecho-muted hover:border-dicecho-primary/45 hover:text-white"
            )}
          >
            <Wrench size={13} />
            线索与工具
          </button>
          {roomType !== "voice" && (
            <LocalMusicVolumeControl
              volume={localMusicVolume}
              onVolumeChange={onLocalMusicVolumeChange}
            />
          )}
          <Button
            variant="ghost"
            size={isMobile ? "icon" : "sm"}
            icon={LogOut}
            onClick={onLeaveRoom}
            title="退出房间"
          >
            {!isMobile && "退出房间"}
          </Button>
        </div>
      </header>

      {roomType === "voice" && voiceConnectionStatus !== "idle" && (
        <div className="shrink-0 px-4 md:px-8 py-2 border-b border-dicecho-border/40 bg-dicecho-card/70">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-slate-200">
              <span
                className={`h-2 w-2 rounded-full ${voiceStatusClass}`}
              ></span>
              {VOICE_STATUS_TEXT[voiceConnectionStatus]}
              {voiceMode === "listen-only" && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  仅收听模式
                </span>
              )}
            </span>
            {voiceNotice && !voiceError && (
              <span className="text-amber-200/90 break-words">
                {voiceNotice}
              </span>
            )}
            {voiceMode === "listen-only" && (
              <button
                type="button"
                onClick={onRetryVoiceMicrophone}
                className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                重试启用麦克风
              </button>
            )}
            {voiceError && (
              <span className="text-rose-300 break-words">{voiceError}</span>
            )}
          </div>
        </div>
      )}
    </>
  );
};
