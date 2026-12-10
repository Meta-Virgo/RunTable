import React, {
  Suspense,
  useState,
  useEffect,
} from "react";
import { LoginModal } from "./components/Login";
import { Welcome } from "./components/Welcome";
import { LoadingScreen } from "./components/LoadingScreen";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { notify } from "./components/FeedbackProvider";
import { RoomHeader } from "./components/RoomHeader";
import { cn } from "./components/UI";
import "@livekit/components-styles";
import { Character } from "./types";
import {
  CharacterModal,
  ChatArea,
  ConclusionModal,
  Dashboard,
  Home,
  LiveKitRoom,
  ModuleModal,
  MusicPlayer,
  RoomAudioRenderer,
  RoomSceneView,
  RoomTools,
  Sidebar,
  StartAudio,
  StatusModal,
  StoryModal,
} from "./components/AppLazyComponents";
import {
  INITIAL_CHAR_STATE,
  PAGE_SIZE,
} from "./constants/appState";
import { useLevelSystem } from "./hooks/useLevelSystem";
import { useAuthProfile } from "./hooks/useAuthProfile";
import { useGlobalPresence } from "./hooks/useGlobalPresence";
import { useRoomSessionState } from "./hooks/useRoomSessionState";
import { useTabletopCommands } from "./hooks/useTabletopCommands";
import { useRoomCharacterActions } from "./hooks/useRoomCharacterActions";
import { clearLocalSupabaseSession, signOut } from "./services/auth";

const LOCAL_MUSIC_VOLUME_STORAGE_KEY = "runtable:music-player-volume";
const DEFAULT_LOCAL_MUSIC_VOLUME = 0.8;

function clampLocalMusicVolume(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_LOCAL_MUSIC_VOLUME;
  return Math.min(1, Math.max(0, value));
}

function readLocalMusicVolume() {
  if (typeof window === "undefined") return DEFAULT_LOCAL_MUSIC_VOLUME;

  const stored = window.localStorage.getItem(LOCAL_MUSIC_VOLUME_STORAGE_KEY);
  if (!stored) return DEFAULT_LOCAL_MUSIC_VOLUME;

  return clampLocalMusicVolume(Number(stored));
}

const App: React.FC = () => {
  // Routing State
  // Improved detection for Welcome page (handles trailing slash and Supabase hash params)
  const [isWelcome, setIsWelcome] = useState(() => {
    const path = window.location.pathname;
    const hash = window.location.hash;
    const search = window.location.search;

    // 1. Explicit path match
    if (path.startsWith("/welcome")) return true;

    // 2. Check for Supabase signup confirmation in hash/search (e.g. #access_token=...&type=signup)
    // This handles cases where redirect might land on root but preserves auth params
    if (
      hash.includes("type=signup") ||
      search.includes("type=signup") ||
      hash.includes("type=invite") ||
      search.includes("type=invite") ||
      hash.includes("type=recovery") ||
      search.includes("type=recovery")
    ) {
      return true;
    }

    return false;
  });

  const { session, authLoading, userNickname, isVip } = useAuthProfile();

  // Level System
  const levelInfo = useLevelSystem(session);

  const roomSession = useRoomSessionState({
    userId: session?.user?.id,
    userNickname,
    pageSize: PAGE_SIZE,
    voiceAccessToken: session?.access_token,
  });
  const {
    currentRoomId,
    roomType,
    token,
    voiceConnectionStatus,
    voiceError,
    voiceMode,
    voiceMicrophoneEnabled,
    voiceNotice,
    characters,
    derivedCharacters,
    logs,
    hasMoreLogs,
    isLoadingMore,
    moduleInfo,
    roomPassword,
    activeCharId,
    isKP,
    roomMemberItems,
    kpId,
    onlineUsers,
    bgMusicUrl,
    isMusicPlaying,
    musicTrackIndex,
  } = roomSession.snapshot;
  const {
    restoreRoomFromUrl,
    joinRoomSession,
    leaveCurrentRoom,
    addLog,
    retryFailedLog,
    deleteCurrentRoom,
    clearCurrentRoomChat,
    deleteCurrentRoomMessage,
    buildCurrentRoomStory,
    removeRoomCharacter,
    kickRoomMemberByUserId,
    concludeCurrentRoom,
    updateModuleSettings,
    updateMusicUrl,
    updateMusicState,
    loadMoreLogs,
    clearRoomSession,
    retryVoiceMicrophone,
  } = roomSession.actions;
  const {
    replaceCharacters,
    selectActiveCharacter,
    markVoiceConnected,
    markVoiceReconnecting,
    markVoiceDisconnected,
    markVoiceError,
  } = roomSession.localUpdates;

  // Application State
  const [view, setView] = useState("main");
  const [isSplitSceneMode, setIsSplitSceneMode] = useState(false);
  const [hasOpenedSceneView, setHasOpenedSceneView] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(() =>
    typeof document === "undefined" ? false : document.visibilityState === "hidden"
  );

  // ✅ 初始化为空数组/空对象，不再使用 DEFAULT_DATA
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const globalOnlineUsers = useGlobalPresence(session?.user?.id);
  const [globalMute, setGlobalMute] = useState(false);
  const [localMusicVolume, setLocalMusicVolumeState] =
    useState(readLocalMusicVolume);

  const setLocalMusicVolume = (nextVolume: number) => {
    const safeVolume = clampLocalMusicVolume(nextVolume);
    setLocalMusicVolumeState(safeVolume);
    if (safeVolume > 0 && globalMute) {
      setGlobalMute(false);
    }
  };

  useEffect(() => {
    window.localStorage.setItem(
      LOCAL_MUSIC_VOLUME_STORAGE_KEY,
      String(localMusicVolume)
    );
  }, [localMusicVolume]);

  useEffect(() => {
    const syncPageVisibility = () => {
      setIsPageHidden(document.visibilityState === "hidden");
    };

    syncPageVisibility();
    document.addEventListener("visibilitychange", syncPageVisibility);
    window.addEventListener("pageshow", syncPageVisibility);

    return () => {
      document.removeEventListener("visibilitychange", syncPageVisibility);
      window.removeEventListener("pageshow", syncPageVisibility);
    };
  }, []);


  // Modal State
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [showCharModal, setShowCharModal] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [editingChar, setEditingChar] = useState<Character | null>(null);
  const [addingRole, setAddingRole] = useState<string>("调查员");
  // 新增：记录正在添加的角色类型，用于新建角色时正确设置 type
  const [addingType, setAddingType] = useState<
    "investigator" | "npc" | "monster"
  >("investigator");
  const [statusTargetId, setStatusTargetId] = useState<string | null>(null);
  const [storyContent, setStoryContent] = useState("");
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [showConclusionModal, setShowConclusionModal] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const { rollDice, handleSend } = useTabletopCommands({
    characters,
    activeCharId,
    isKP,
    addLog,
  });
  const {
    duplicateCharacter,
    saveRoomCharacter,
    deleteRoomCharacter,
    updateCharacterVitals,
  } = useRoomCharacterActions({
    currentRoomId,
    userId: session?.user?.id,
    characters,
    setCharacters: replaceCharacters,
    setActiveCharId: selectActiveCharacter,
    addLog,
  });

  // Session Restoration (URL & Persistence)
  useEffect(() => {
    if (!authLoading && session?.user && !currentRoomId) {
      restoreRoomFromUrl();
    }
  }, [session, authLoading, currentRoomId, restoreRoomFromUrl]);

  useEffect(() => {
    if (!authLoading && !session?.user && currentRoomId) {
      clearRoomSession();
    }
  }, [authLoading, clearRoomSession, currentRoomId, session]);

  useEffect(() => {
    setHasOpenedSceneView(false);
  }, [currentRoomId]);

  useEffect(() => {
    if (view === "scene") {
      setHasOpenedSceneView(true);
    }
  }, [view]);

  // Responsive Check
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile) setSidebarOpen(false);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // --- Helpers ---
  const handleJoinRoom = async (
    roomId: string,
    charId: string,
    password?: string | null,
    isRestoring = false,
    invitation?: { invitationId?: string; inviteToken?: string }
  ) => {
    const result = await joinRoomSession({
      roomId,
      charId,
      password,
      isRestoring,
      invitationId: invitation?.invitationId,
      inviteToken: invitation?.inviteToken,
    });

    if (!result.ok && result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleShowStory = async () => {
    setShowStoryModal(true);
    setIsGeneratingStory(true);
    setStoryContent("");

    try {
      const result = await buildCurrentRoomStory();
      setStoryContent(result.ok && result.story ? result.story : result.message || "");
    } catch (error: any) {
      const message = error?.message || "生成战报失败，请稍后重试";
      setStoryContent(message);
      notify(message, { tone: "error" });
    } finally {
      setIsGeneratingStory(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    const result = await deleteCurrentRoomMessage(messageId);
    if (!result.ok && result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  // --- CRUD ---
  const handleDuplicateCharacter = async (char: Character) => {
    const result = await duplicateCharacter(char);
    if (!result.ok && result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleSaveCharacter = async (char: Character) => {
    const result = await saveRoomCharacter(char, editingChar);
    if (result.ok) {
      setShowCharModal(false);
      setEditingChar(null);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    const result = await deleteRoomCharacter(id);
    if (result.ok) {
      setShowCharModal(false);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleRemoveCharacter = async (id: string) => {
    const result = await removeRoomCharacter(id);
    if (result.ok) {
      setShowCharModal(false);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleKickMember = async (userId: string) => {
    const result = await kickRoomMemberByUserId(userId);
    if (result.ok) {
      setShowCharModal(false);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleUpdateStatus = async (hp: number, san: number, mp: number) => {
    const result = await updateCharacterVitals(statusTargetId, hp, san, mp);
    if (result.ok) {
      setShowStatusModal(false);
      setStatusTargetId(null);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleDeleteRoom = async () => {
    const result = await deleteCurrentRoom();
    if (result.ok) {
      setView("main");
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleClearChat = async () => {
    const result = await clearCurrentRoomChat();
    if (!result.ok && result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const activeChar =
    activeCharId === "pc"
      ? { name: "守秘人", role: "Keeper" }
      : characters.find((c) => c.id === activeCharId) || {
          name: "未知",
          role: "Unknown",
        };
  const statusTargetChar = statusTargetId
    ? characters.find((c) => c.id === statusTargetId) || null
    : null;

  const handleConcludeGame = async (outcomes: Record<string, string>) => {
    const result = await concludeCurrentRoom(outcomes);
    if (result.ok) {
      notify("结团成功！房间已归档。", { tone: "success" });
      setShowConclusionModal(false);
      setView("main");
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleSignOut = async () => {
    try {
      const { error } = await signOut();
      if (error) throw error;
    } catch (error) {
      console.warn("Logout error (safe to ignore):", error);
      // Fallback: Manually clear session from local storage if network request fails
      // This ensures the user is logged out locally even if the server request was aborted
      clearLocalSupabaseSession();
    } finally {
      // Force state reset
      clearRoomSession();
    }
  };

  const handleLeaveRoom = async () => {
    await leaveCurrentRoom();
  };

  const handleLoginRequest = () => {
    setShowLoginModal(true);
  };


  if (isWelcome) {
    return (
      <Welcome
        onNavigate={(path) => {
          if (path === "/") {
            setIsWelcome(false);
          }
        }}
      />
    );
  }

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (!currentRoomId) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Home
          key={session?.user?.id ?? "guest"}
          onJoinRoom={handleJoinRoom}
          isAuthenticated={Boolean(session?.user)}
          onAuthAction={session?.user ? handleSignOut : handleLoginRequest}
          onLoginRequest={handleLoginRequest}
          onlineUsers={globalOnlineUsers}
          levelInfo={levelInfo}
        />
        <LoginModal
          open={!session?.user && showLoginModal}
          onClose={() => setShowLoginModal(false)}
        />
      </Suspense>
    );
  }

  if (!session?.user) {
    return <LoadingScreen />;
  }

  const currentUserId = session.user.id;
  const isDesktopSplitActive = isSplitSceneMode && view === "main" && !isMobile;
  const shouldRenderSceneView =
    hasOpenedSceneView || view === "scene" || isDesktopSplitActive;

  const appContent = (
    <Suspense fallback={<LoadingScreen />}>
      <div className="flex h-[100dvh] overflow-hidden dicecho-page-bg text-slate-200 font-sans selection:bg-dicecho-primary/30">

      <Sidebar
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        view={view}
        setView={setView}
        activeCharId={activeCharId}
        setActiveCharId={selectActiveCharacter}
        characters={derivedCharacters}
        onOpenStatusEdit={(id) => {
          setStatusTargetId(id);
          setShowStatusModal(true);
        }}
        onKickMember={handleKickMember}
        isMobile={isMobile}
        isKP={isKP}
        roomMemberItems={roomMemberItems}
        kpOnline={kpId ? onlineUsers.has(kpId) : false}
        userNickname={userNickname}
        roomType={roomType}
        isVoiceConnected={voiceConnectionStatus === "connected"}
      />

      <main className="flex-1 flex min-h-0 flex-col relative min-w-0">
        <RoomHeader
          moduleInfo={moduleInfo}
          isKP={isKP}
          isMobile={isMobile}
          view={view}
          isDesktopSplitActive={isDesktopSplitActive}
          roomType={roomType}
          voiceConnectionStatus={voiceConnectionStatus}
          voiceMode={voiceMode}
          voiceNotice={voiceNotice}
          voiceError={voiceError}
          localMusicVolume={localMusicVolume}
          characterCount={derivedCharacters.length}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenModuleModal={() => setShowModuleModal(true)}
          onSelectSplitView={() => {
            setView("main");
            setIsSplitSceneMode(true);
            setHasOpenedSceneView(true);
          }}
          onSelectChatView={() => {
            setView("main");
            setIsSplitSceneMode(false);
          }}
          onSelectSceneView={() => {
            setIsSplitSceneMode(false);
            setHasOpenedSceneView(true);
            setView("scene");
          }}
          onToggleView={(target) => setView(view === target ? "main" : target)}
          onLocalMusicVolumeChange={setLocalMusicVolume}
          onRetryVoiceMicrophone={retryVoiceMicrophone}
          onLeaveRoom={handleLeaveRoom}
        />

        <div className="relative min-h-0 flex-1 overflow-hidden">
        {view !== "setup" &&
        view !== "music" &&
        view !== "tools" &&
        view !== "scene" ? (
          <div
            className={cn(
              "absolute inset-0 flex min-h-0 flex-col",
              isDesktopSplitActive && "xl:right-[44%]"
            )}
          >
            <ErrorBoundary compact scopeName="聊天区">
              <ChatArea
                logs={logs}
                activeChar={activeChar}
                activeCharId={activeCharId}
                characters={derivedCharacters}
                moduleInfo={moduleInfo}
                onSend={(text, recipientId, type, quote) =>
                  handleSend(text, recipientId, type, quote)
                }
                onRollDice={rollDice}
                onShowStory={handleShowStory}
                onDeleteMessage={handleDeleteMessage}
                onRetryMessage={retryFailedLog}
                onLoadMore={loadMoreLogs}
                hasMore={hasMoreLogs}
                isLoading={isLoadingMore}
                isKP={isKP}
                kpId={kpId}
                isVip={isVip}
              />
            </ErrorBoundary>
          </div>
        ) : view === "setup" ? (
          <div className="absolute inset-0 flex min-h-0 flex-col">
          <Dashboard
            characters={derivedCharacters}
            onAddChar={(roleLabel) => {
              // 接收 role 标签，例如 "NPC", "怪物"
              setEditingChar(null);

              // 1. 根据标签推断 type
              let dbType: "investigator" | "npc" | "monster" = "investigator";
              if (roleLabel === "NPC") dbType = "npc";
              if (roleLabel === "怪物") dbType = "monster";

              setAddingType(dbType); // 保存 type
              setAddingRole(roleLabel); // 保存 role
              setShowCharModal(true);
            }}
            onEditChar={(char) => {
              setEditingChar(char);
              setShowCharModal(true);
            }}
            onDuplicateChar={handleDuplicateCharacter}
            isKP={isKP}
          />
          </div>
        ) : view === "tools" ? (
          <div className="absolute inset-0 flex min-h-0 flex-col">
          <RoomTools
            roomId={currentRoomId}
            isKP={isKP}
            userId={currentUserId}
            logs={logs}
            onDeleteRoom={handleDeleteRoom}
            onClearChat={handleClearChat}
            onConcludeGame={() => setShowConclusionModal(true)}
          />
          </div>
        ) : null}

        {shouldRenderSceneView && (
          <div
            aria-hidden={view !== "scene" && !isDesktopSplitActive}
            className={cn(
              "absolute inset-0 flex min-h-0 transition-opacity duration-150",
              view === "scene"
                ? "visible z-10 opacity-100"
                : isDesktopSplitActive
                  ? "invisible pointer-events-none z-0 opacity-0 xl:visible xl:pointer-events-auto xl:left-[56%] xl:z-10 xl:border-l xl:border-dicecho-border/45 xl:opacity-100"
                  : "invisible pointer-events-none z-0 opacity-0"
            )}
          >
            <ErrorBoundary compact scopeName="战术桌布">
              <RoomSceneView
                key={currentRoomId}
                roomId={currentRoomId}
                isKP={isKP}
                currentUserId={currentUserId}
                characters={derivedCharacters}
                roomMemberItems={roomMemberItems}
              />
            </ErrorBoundary>
          </div>
        )}
        </div>

        <ErrorBoundary compact scopeName="背景音乐播放器">
          <MusicPlayer
            url={bgMusicUrl}
            isKP={isKP}
            onUpdateUrl={updateMusicUrl}
            mode={view === "music" ? "sidebar" : "fixed"}
            className={
              view === "music" ? "absolute inset-0 z-10 bg-dicecho-panel pt-16" : ""
            }
            isMobile={isMobile}
            isHidden={view !== "music" || roomType === "voice"}
            globalMute={globalMute}
            volume={localMusicVolume}
            syncedIsPlaying={isMusicPlaying}
            syncedTrackIndex={musicTrackIndex}
            onUpdateSyncState={updateMusicState}
          />
        </ErrorBoundary>
      </main>

      {/* Modals */}
      {showConclusionModal && (
        <ConclusionModal
          characters={characters.filter(
            (c) => c.type === "investigator" || c.role === "调查员"
          )}
          onConfirm={handleConcludeGame}
          onClose={() => setShowConclusionModal(false)}
        />
      )}

      {showModuleModal && (
        <ModuleModal
          info={moduleInfo}
          password={roomPassword}
          currentUserId={currentUserId}
          onSave={async (info, password) => {
            const result = await updateModuleSettings(info, password);
            if (result.message) {
              notify(result.message, { tone: result.ok ? "info" : "error" });
            }
          }}
          onClose={() => setShowModuleModal(false)}
        />
      )}

      {showCharModal && (
        <CharacterModal
          initialData={
            editingChar || {
              ...INITIAL_CHAR_STATE,
              role: addingRole,
              type: addingType,
            }
          } // 传入 type
          isEditing={!!editingChar}
          onSave={handleSaveCharacter}
          onDelete={isKP ? handleDeleteCharacter : undefined} // 仅 KP 可删除档案
          onRemove={isKP ? handleRemoveCharacter : undefined} // KP 可以移出 PC
          onClose={() => setShowCharModal(false)}
          readOnly={!isKP && editingChar?.user_id !== currentUserId} // 增加只读保护
        />
      )}

      {showStatusModal && statusTargetChar && (
        <StatusModal
          char={statusTargetChar}
          onSave={handleUpdateStatus}
          onClose={() => {
            setShowStatusModal(false);
            setStatusTargetId(null);
          }}
        />
      )}

      {showStoryModal && (
        <StoryModal
          content={storyContent}
          isLoading={isGeneratingStory}
          onClose={() => setShowStoryModal(false)}
        />
      )}
      </div>
    </Suspense>
  );

  if (roomType === "voice") {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <LiveKitRoom
          token={token || undefined}
          serverUrl={import.meta.env.VITE_LIVEKIT_URL}
          connect={Boolean(token)}
          options={{
            disconnectOnPageLeave: false,
          }}
          connectOptions={{
            maxRetries: 5,
            peerConnectionTimeout: 30_000,
            websocketTimeout: 30_000,
          }}
          audio={
            voiceMicrophoneEnabled
              ? {
                  echoCancellation: true,
                  noiseSuppression: true,
                  autoGainControl: true,
                }
              : false
          }
          video={false}
          data-lk-theme="default"
          onConnected={() => {
            markVoiceConnected();
          }}
          onDisconnected={() => {
            if (isPageHidden) {
              markVoiceReconnecting();
              return;
            }

            markVoiceDisconnected("语音连接已断开，正在尝试保持当前房间连接。");
          }}
          onError={(error) => {
            console.error("LiveKit Error:", error);
            markVoiceError(error.message || "语音房间连接异常");
          }}
        >
          {appContent}
          {token && (
            <>
              <RoomAudioRenderer />
              <StartAudio label="点击开启声音" />
            </>
          )}
        </LiveKitRoom>
      </Suspense>
    );
  }

  return appContent;
};

export default App;
