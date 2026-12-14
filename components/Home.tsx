import React, { Suspense, useState, useEffect } from "react";
import { Room, Character, type ModuleTemplate } from "../types";
import { Button, Input, Textarea, Modal, cn } from "./UI";
import { notify } from "./FeedbackProvider";
import {
  Plus,
  User,
  Edit2,
  BookOpen,
  ArrowUp,
  X,
} from "lucide-react";
import { AvatarUpload } from "./AvatarUpload";
import { CoverImageUpload } from "./CoverImageUpload";
import { fetchModuleTemplates } from "../services/moduleMarketplace";
import { useLobbyCatalog } from "../hooks/useLobbyCatalog";
import { useHomeProfileData } from "../hooks/useHomeProfileData";
import { useSocialMessageBadges } from "../hooks/useSocialMessages";
import { useInvestigatorLibrary } from "../hooks/useInvestigatorLibrary";
import {
  HomeHeader,
  HomeMobileNav,
  type HomeTab,
} from "./home/HomeNavigation";
import { HomeHistoryModal } from "./home/HomeHistoryModal";
import { HomeLobbyView } from "./home/HomeLobbyView";
import {
  CharacterCardSkeleton,
  FeedSkeletonList,
} from "./Skeleton";
import {
  createRoom,
  setRoomPassword,
  updateRoomDetails,
} from "../services/rooms";
import { getCurrentUser } from "../services/auth";
import { useSquareNotifications } from "../hooks/useSquareNotifications";
import { INITIAL_CHAR_STATE } from "../constants/appState";
import { lazyWithRetry } from "../utils/lazyWithRetry";

const Square = lazyWithRetry(() =>
  import("./Square").then((module) => ({ default: module.Square }))
);
const ModuleMarketplace = lazyWithRetry(() =>
  import("./moduleMarketplace/ModuleMarketplace").then((module) => ({
    default: module.ModuleMarketplace,
  }))
);
const HomeAccountViews = lazyWithRetry(() =>
  import("./home/HomeAccountViews").then((module) => ({
    default: module.HomeAccountViews,
  }))
);
const Friends = lazyWithRetry(() =>
  import("./Friends").then((module) => ({ default: module.Friends }))
);
const Messages = lazyWithRetry(() =>
  import("./Messages").then((module) => ({ default: module.Messages }))
);
const CharacterModal = lazyWithRetry(() =>
  import("./modals/CharacterModal").then((module) => ({
    default: module.CharacterModal,
  }))
);

const LazyTabFallback: React.FC = () => (
  <div className="space-y-4 py-6">
    <FeedSkeletonList count={2} />
  </div>
);

interface HomeProps {
  onJoinRoom: (
    roomId: string,
    charId: string | "pc",
    password?: string | null,
    isRestoring?: boolean,
    invitation?: { invitationId?: string; inviteToken?: string }
  ) => void;
  isAuthenticated: boolean;
  onAuthAction: () => void;
  onLoginRequest: () => void;
  onlineUsers: Set<string>;
  levelInfo?: {
    level: number;
    experience: number;
    nextLevelExp: number;
    claimReward: (type: "login" | "30m" | "60m" | "120m") => Promise<any>;
    dailyActivity: any;
  };
}

export const Home: React.FC<HomeProps> = ({
  onJoinRoom,
  isAuthenticated,
  onAuthAction,
  onLoginRequest,
  onlineUsers = new Set(),
  levelInfo,
}) => {
  const [activeTab, setActiveTab] = useState<HomeTab>("rooms");
  const [hasOpenedSquare, setHasOpenedSquare] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showSocialDrawer, setShowSocialDrawer] = useState(false);
  const [socialDrawerTab, setSocialDrawerTab] = useState<"friends" | "messages">(
    "friends"
  );
  const [featuredModule, setFeaturedModule] = useState<ModuleTemplate | null>(
    null
  );
  const [isLoadingFeaturedModule, setIsLoadingFeaturedModule] = useState(true);

  // Rooms State
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomTitle, setNewRoomTitle] = useState("");
  const [newRoomDesc, setNewRoomDesc] = useState("");
  const [newRoomCoverImageUrl, setNewRoomCoverImageUrl] = useState("");
  const [newRoomPassword, setNewRoomPassword] = useState("");
  const [newRoomType, setNewRoomType] = useState<"text" | "voice">("text");

  const [editingRoom, setEditingRoom] = useState<Room | null>(null);

  // Characters State
  const [showCharModal, setShowCharModal] = useState(false);
  const [editingChar, setEditingChar] = useState<Character | null>(null);

  // Profile Edit State
  const [settingsSection, setSettingsSection] = useState<
    "profile" | "security"
  >("profile");
  const [editNickname, setEditNickname] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editAvatar, setEditAvatar] = useState<string | null>(null);

  // Change Password State
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [historyTab, setHistoryTab] = useState<"kp" | "player">("player");
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [messageCenterPane, setMessageCenterPane] = useState<
    "social" | "square"
  >("social");
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("room_invite")
  );

  // Friend Requests Count
  const [showBackToTop, setShowBackToTop] = useState(false);
  const mainRef = React.useRef<HTMLElement>(null);
  const {
    currentUserId,
    userCode,
    userEmail,
    userNickname,
    userBio,
    userAvatar,
    userCreatedAt,
    isVip,
    kpHistory,
    playerHistory,
    friendRequestCount,
    saveProfile,
    changePassword,
  } = useHomeProfileData();
  const {
    myCharacters,
    isLoadingCharacters,
    saveInvestigator,
    deleteInvestigator,
  } = useInvestigatorLibrary();
  const {
    filteredRooms,
    isLoadingRooms,
    roomLoadError,
    searchQuery,
    setSearchQuery,
    roomFilter,
    setRoomFilter,
    sortMode,
    setSortMode,
    refreshRooms,
  } = useLobbyCatalog({
    currentUserId,
    characters: myCharacters,
    onlineUsers,
  });
  const {
    notifications,
    unreadCount,
    refreshNotifications,
    markAsRead,
    deleteNotification,
  } = useSquareNotifications(
    currentUserId ? { id: currentUserId } : null,
    activeTab === "notifications"
  );
  const socialBadges = useSocialMessageBadges(currentUserId);

  useEffect(() => {
    setEditNickname(userNickname || "");
    setEditBio(
      userBio && userBio !== "NaN" && userBio !== "null" ? userBio : ""
    );
    setEditAvatar(userAvatar);
  }, [userAvatar, userBio, userNickname]);

  const requestLogin = React.useCallback(() => {
    onLoginRequest();
  }, [onLoginRequest]);

  const handleSelectTab = React.useCallback(
    (tab: HomeTab) => {
      if (
        !isAuthenticated &&
        tab !== "rooms" &&
        tab !== "modules" &&
        tab !== "characters" &&
        tab !== "square"
      ) {
        requestLogin();
        return;
      }
      if (tab === "settings") {
        setSettingsSection("profile");
      }
      setActiveTab(tab);
    },
    [isAuthenticated, requestLogin]
  );

  useEffect(() => {
    let active = true;
    fetchModuleTemplates()
      .then(({ data }) => {
        if (active && data && data.length > 0) {
          setFeaturedModule(data[0]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingFeaturedModule(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showSocialDrawer) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSocialDrawer(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showSocialDrawer]);

  useEffect(() => {
    setShowBackToTop(false);
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "square") setHasOpenedSquare(true);
  }, [activeTab]);

  useEffect(() => {
    if (
      !isAuthenticated &&
      activeTab !== "rooms" &&
      activeTab !== "modules" &&
      activeTab !== "characters" &&
      activeTab !== "square"
    ) {
      setActiveTab("rooms");
    }
  }, [activeTab, isAuthenticated]);

  useEffect(() => {
    if (!pendingInviteToken) return;
    if (!isAuthenticated) {
      requestLogin();
      return;
    }
    setMessageCenterPane("social");
    setActiveTab("notifications");
  }, [isAuthenticated, pendingInviteToken, requestLogin]);

  // Handle scroll for non-square tabs
  useEffect(() => {
    const handleScroll = () => {
      if (activeTab === "square") return;

      if (mainRef.current) {
        const scrollTop = mainRef.current.scrollTop;
        setShowBackToTop(scrollTop > 300);

      }
    };

    const container = mainRef.current;
    if (container) {
      container.addEventListener("scroll", handleScroll);
    }
    return () => {
      if (container) {
        container.removeEventListener("scroll", handleScroll);
      }
    };
  }, [activeTab]);

  const scrollToTop = () => {
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleCreateRoom = async () => {
    if (!isAuthenticated) {
      requestLogin();
      return;
    }

    if (!newRoomTitle.trim()) return;
    setLoading(true);

    const {
      data: { user },
    } = await getCurrentUser();
    if (!user) {
      setLoading(false);
      requestLogin();
      return;
    }

    const { data, error } = await createRoom({
      title: newRoomTitle,
      description: newRoomDesc,
      coverImageUrl: newRoomCoverImageUrl.trim() || null,
      kpId: user.id,
      hasPassword: !!newRoomPassword,
      type: newRoomType,
    });

    if (data) {
      if (newRoomPassword) {
        try {
          await setRoomPassword(data.id, newRoomPassword);
        } catch (passwordError: any) {
          notify("房间已创建，但密码保存失败: " + passwordError.message, {
            tone: "warning",
          });
          setLoading(false);
          return;
        }
      }
      setNewRoomTitle("");
      setNewRoomDesc("");
      setNewRoomCoverImageUrl("");
      setNewRoomPassword("");
      setNewRoomType("text");
      setShowCreateRoom(false);
      refreshRooms();
      onJoinRoom(data.id, "pc"); // Creator joins as KP (pc)
    }
    setLoading(false);
    if (error) {
      notify("创建房间失败: " + error.message, { tone: "error" });
    }
  };

  const handleUpdateRoom = async () => {
    if (!editingRoom || !editingRoom.title.trim()) return;
    setLoading(true);
    try {
      const { error } = await updateRoomDetails(editingRoom.id, {
        title: editingRoom.title,
        description: editingRoom.description,
        cover_image_url: editingRoom.cover_image_url || null,
      });

      if (!error) {
        if (editingRoom.password !== undefined) {
          try {
            await setRoomPassword(editingRoom.id, editingRoom.password || "");
          } catch (passwordError: any) {
            notify("房间已更新，但密码保存失败: " + passwordError.message, {
              tone: "warning",
            });
            return;
          }
        }
        setEditingRoom(null);
        notify("房间信息已更新", { tone: "success" });
      } else {
        notify("更新房间失败: " + error.message, { tone: "error" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateProfile = async () => {
    setLoading(true);
    try {
      const result = await saveProfile({
        nickname: editNickname,
        bio: editBio,
        avatar_url: editAvatar,
      });

      if (result.ok) {
        notify("个人资料已保存", { tone: "success" });
      } else if (result.message) {
        notify(result.message, { tone: "error" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmNewPassword) {
      notify("两次输入的密码不一致", { tone: "warning" });
      return;
    }
    setLoading(true);
    try {
      const result = await changePassword(newPassword);

      if (result.ok) {
        notify("密码修改成功", { tone: "success" });
        setNewPassword("");
        setConfirmNewPassword("");
      } else if (result.message) {
        notify(result.message, { tone: "error" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetProfileForm = () => {
    setEditNickname(userNickname || "");
    setEditBio(
      userBio && userBio !== "NaN" && userBio !== "null" ? userBio : ""
    );
    setEditAvatar(userAvatar);
  };

  const handleDeleteNotification = async (notificationId: string) => {
    const result = await deleteNotification(notificationId);
    if (!result.ok && result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleSaveCharacter = async (char: Character) => {
    const result = await saveInvestigator(char, editingChar);
    if (result.ok) {
      setShowCharModal(false);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    const result = await deleteInvestigator(id);
    if (result.ok) {
      setShowCharModal(false);
    } else if (result.message) {
      notify(result.message, { tone: "error" });
    }
  };

  return (
    <div className="h-[100dvh] overflow-hidden dicecho-page-bg text-slate-200 flex flex-col font-sans selection:bg-dicecho-primary/30">
      <HomeHeader
        activeTab={activeTab}
        friendRequestCount={friendRequestCount}
        socialMessageCount={socialBadges.total}
        notificationUnreadCount={unreadCount + socialBadges.total}
        onSelectTab={handleSelectTab}
        onOpenSocialDrawer={() => setShowSocialDrawer((prev) => !prev)}
        isSocialDrawerOpen={showSocialDrawer}
        isAuthenticated={isAuthenticated}
        userAvatar={userAvatar}
        userNickname={userNickname}
        onAuthAction={onAuthAction}
        onLoginRequest={requestLogin}
      />

      <main
        ref={mainRef}
        className={`flex-1 w-full overscroll-contain ${
          activeTab === "square"
            ? "overflow-hidden flex flex-col"
            : "overflow-y-auto custom-scrollbar"
        }`}
      >
        {hasOpenedSquare && (
          <div className={activeTab === "square" ? "flex flex-1 min-h-0 flex-col" : "hidden"}>
            <HomeMobileNav
              activeTab={activeTab}
              friendRequestCount={friendRequestCount}
              socialMessageCount={socialBadges.total}
              onSelectTab={handleSelectTab}
              isAuthenticated={isAuthenticated}
              onLoginRequest={requestLogin}
              mode="square"
            />
            <div className="relative flex-1 min-h-0">
              <Suspense
                fallback={
                  <div className="h-full overflow-hidden p-4 md:p-6">
                    <div className="mx-auto max-w-4xl space-y-6">
                      <FeedSkeletonList count={3} />
                    </div>
                  </div>
                }
              >
                <Square
                  onLoginRequest={requestLogin}
                  isActive={activeTab === "square"}
                />
              </Suspense>
            </div>
          </div>
        )}

        <div className={activeTab === "square" ? "hidden" : undefined}>
          <div
            className="container mx-auto max-w-screen-2xl p-4 md:p-8"
          >
            {/* Mobile Nav */}
            <HomeMobileNav
              activeTab={activeTab}
              friendRequestCount={friendRequestCount}
              socialMessageCount={socialBadges.total}
              onSelectTab={handleSelectTab}
              isAuthenticated={isAuthenticated}
              onLoginRequest={requestLogin}
              mode="default"
            />

            {activeTab === "rooms" ? (
              <HomeLobbyView
                isAuthenticated={isAuthenticated}
                currentUserId={currentUserId}
                filteredRooms={filteredRooms}
                isLoadingRooms={isLoadingRooms}
                roomLoadError={roomLoadError}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                roomFilter={roomFilter}
                setRoomFilter={setRoomFilter}
                sortMode={sortMode}
                setSortMode={setSortMode}
                myCharacters={myCharacters}
                onlineUsers={onlineUsers}
                onJoinRoom={onJoinRoom}
                showCreateRoom={showCreateRoom}
                setShowCreateRoom={setShowCreateRoom}
                newRoomTitle={newRoomTitle}
                setNewRoomTitle={setNewRoomTitle}
                newRoomDesc={newRoomDesc}
                setNewRoomDesc={setNewRoomDesc}
                newRoomCoverImageUrl={newRoomCoverImageUrl}
                setNewRoomCoverImageUrl={setNewRoomCoverImageUrl}
                newRoomPassword={newRoomPassword}
                setNewRoomPassword={setNewRoomPassword}
                newRoomType={newRoomType}
                setNewRoomType={setNewRoomType}
                loading={loading}
                onCreateRoom={handleCreateRoom}
                onRefreshRooms={refreshRooms}
                onLoginRequest={requestLogin}
                featuredModule={featuredModule}
                isLoadingFeaturedModule={isLoadingFeaturedModule}
                onOpenModulesTab={() => handleSelectTab("modules")}
                onOpenCharactersTab={() => handleSelectTab("characters")}
                onCreateCharacter={() => {
                  if (!isAuthenticated) {
                    requestLogin();
                    return;
                  }
                  setEditingChar(null);
                  setShowCharModal(true);
                }}
                onEditCharacter={(char) => {
                  setEditingChar(char);
                  setShowCharModal(true);
                }}
              />
            ) : activeTab === "modules" ? (
              <Suspense fallback={<LazyTabFallback />}>
                <ModuleMarketplace
                  isAuthenticated={isAuthenticated}
                  currentUserId={currentUserId}
                  onLoginRequest={requestLogin}
                  onJoinRoom={onJoinRoom}
                  onRoomCreated={refreshRooms}
                />
              </Suspense>
            ) : activeTab === "characters" ? (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-white">车卡列表</h2>
                  <Button
                    icon={Plus}
                    onClick={() => {
                      if (!isAuthenticated) {
                        requestLogin();
                        return;
                      }
                      setEditingChar(null);
                      setShowCharModal(true);
                    }}
                  >
                    新建角色
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {isLoadingCharacters ? (
                    Array.from({ length: 6 }).map((_, index) => (
                      <div key={index}>
                        <CharacterCardSkeleton />
                      </div>
                    ))
                  ) : (
                    myCharacters.map((char) => (
                      <div
                        key={char.id}
                        className="bg-dicecho-card/80 border border-dicecho-border/40 hover:border-dicecho-primary/50 rounded-lg p-5 transition-all group relative overflow-hidden shadow-sm"
                      >
                        <div className="flex gap-4 mb-3">
                          <div className="flex-shrink-0">
                            <AvatarUpload
                              url={char.avatar_url}
                              onUpload={() => {}}
                              editable={false}
                              size={64}
                            />
                          </div>
                          <div className="flex-grow">
                            <div className="flex justify-between items-start">
                              <div>
                                <h3 className="font-bold text-white text-lg">
                                  {char.name}
                                </h3>
                                <p className="text-xs text-slate-400 mt-1">
                                  {char.sex} · {char.age}岁
                                </p>
                              </div>
                              <div className="text-right">
                                <div className="text-lg font-mono font-bold text-dicecho-primary">
                                  {char.hp}
                                  <span className="text-xs text-slate-500 ml-1">
                                    HP
                                  </span>
                                </div>
                                <div className="text-sm font-mono text-slate-500">
                                  {char.san} SAN
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="mb-4">
                          <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">
                            {char.backstory || "暂无背景故事..."}
                          </p>
                        </div>

                        <div>
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-full"
                            onClick={() => {
                              setEditingChar(char);
                              setShowCharModal(true);
                            }}
                          >
                            编辑档案
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                  {!isLoadingCharacters && myCharacters.length === 0 && (
                    <div className="col-span-full py-12 text-center text-dicecho-muted border-2 border-dashed border-dicecho-border/40 rounded-lg">
                      <User size={48} className="mx-auto mb-3 opacity-20" />
                      <p>还没有创建角色，点击右上角新建</p>
                    </div>
                  )}
                </div>
              </div>
            ) : activeTab === "friends" ? (
              <Suspense fallback={<LazyTabFallback />}>
                <Friends
                  currentUser={
                    currentUserId
                      ? {
                          id: currentUserId,
                          nickname: userNickname,
                          bio: userBio,
                          user_code: userCode || undefined,
                          created_at: userCreatedAt || "",
                          is_vip: isVip,
                          avatar_url: userAvatar,
                        }
                      : null
                  }
                  onOpenDirectMessage={(profile) => {
                    setMessageCenterPane("social");
                    setActiveTab("notifications");
                    window.setTimeout(() => {
                      window.dispatchEvent(
                        new CustomEvent("runtable:open-direct-message", {
                          detail: { userId: profile.id },
                        })
                      );
                    }, 0);
                  }}
                />
              </Suspense>
            ) : (
              <Suspense fallback={<LazyTabFallback />}>
                <HomeAccountViews
                activeTab={
                  activeTab === "settings"
                    ? "settings"
                    : activeTab === "notifications" || activeTab === "messages"
                      ? "notifications"
                      : "profile"
                }
                messageCenterPane={messageCenterPane}
                onSelectMessageCenterPane={setMessageCenterPane}
                settingsSection={settingsSection}
                setSettingsSection={setSettingsSection}
                currentUserId={currentUserId}
                userCode={userCode}
                userNickname={userNickname || userEmail || null}
                userBio={userBio}
                userAvatar={userAvatar}
                userCreatedAt={userCreatedAt}
                isVip={isVip}
                levelInfo={levelInfo}
                kpHistory={kpHistory}
                playerHistory={playerHistory}
                editNickname={editNickname}
                setEditNickname={setEditNickname}
                editBio={editBio}
                setEditBio={setEditBio}
                editAvatar={editAvatar}
                setEditAvatar={setEditAvatar}
                newPassword={newPassword}
                setNewPassword={setNewPassword}
                confirmNewPassword={confirmNewPassword}
                setConfirmNewPassword={setConfirmNewPassword}
                loading={loading}
                notifications={notifications}
                unreadCount={unreadCount}
                socialMessageCount={socialBadges.total}
                myCharacters={myCharacters}
                initialInviteToken={pendingInviteToken}
                onMarkNotificationRead={markAsRead}
                onDeleteNotification={handleDeleteNotification}
                onRefreshNotifications={refreshNotifications}
                onLoginRequest={requestLogin}
                onJoinRoom={onJoinRoom}
                onInviteTokenHandled={() => {
                  setPendingInviteToken(null);
                  const url = new URL(window.location.href);
                  url.searchParams.delete("room_invite");
                  window.history.replaceState(null, "", url);
                  void socialBadges.refresh();
                }}
                onSaveProfile={handleUpdateProfile}
                onResetProfile={handleResetProfileForm}
                  onChangePassword={handleChangePassword}
                  onShowHistory={() => setShowHistoryModal(true)}
                />
              </Suspense>
            )}
          </div>
        </div>
      </main>

      {/* Back to Top Button */}
      <button
        onClick={scrollToTop}
        className={cn(
          "fixed bottom-8 right-8 z-50 p-3 bg-dicecho-primary-strong text-white rounded-full shadow-lg shadow-black/20 transition-opacity duration-150 hover:bg-dicecho-primary",
          activeTab === "rooms" && showBackToTop
            ? "opacity-100"
            : "opacity-0 pointer-events-none"
        )}
      >
        <ArrowUp size={24} />
      </button>

      {/* Edit Room Modal */}
      {editingRoom && (
        <Modal
          onClose={() => setEditingRoom(null)}
          title="编辑模组/房间"
          icon={BookOpen}
          className="max-w-xl"
        >
          <div className="p-6 space-y-4">
            <Input
              label="房间标题"
              value={editingRoom.title}
              onChange={(e) =>
                setEditingRoom({ ...editingRoom, title: e.target.value })
              }
            />
            <CoverImageUpload
              value={editingRoom.cover_image_url || ""}
              onChange={(url) =>
                setEditingRoom({
                  ...editingRoom,
                  cover_image_url: url,
                })
              }
              currentUserId={currentUserId}
              disabled={loading}
            />
            <Input
              label="房间密码 (留空公开)"
              value={editingRoom.password || ""}
              onChange={(e) =>
                setEditingRoom({ ...editingRoom, password: e.target.value })
              }
              type="password"
              placeholder="留空则为公开房间"
            />
            <Textarea
              label="简介"
              value={editingRoom.description || ""}
              onChange={(e) =>
                setEditingRoom({ ...editingRoom, description: e.target.value })
              }
              rows={5}
            />
          </div>
          <div className="px-6 py-4 border-t border-white/10 bg-white/5 flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setEditingRoom(null)}>
              取消
            </Button>
            <Button
              onClick={handleUpdateRoom}
              disabled={!editingRoom.title.trim() || loading}
              icon={Edit2}
            >
              {loading ? "保存中..." : "保存修改"}
            </Button>
          </div>
        </Modal>
      )}

      {showCharModal && (
        <Suspense fallback={null}>
          <CharacterModal
            initialData={editingChar || INITIAL_CHAR_STATE}
            isEditing={!!editingChar}
            onSave={handleSaveCharacter}
            onDelete={
              editingChar
                ? () => handleDeleteCharacter(editingChar.id)
                : undefined
            }
            onClose={() => setShowCharModal(false)}
          />
        </Suspense>
      )}

      <HomeHistoryModal
        open={showHistoryModal}
        historyTab={historyTab}
        setHistoryTab={setHistoryTab}
        kpHistory={kpHistory}
        playerHistory={playerHistory}
        onClose={() => setShowHistoryModal(false)}
      />

      {showSocialDrawer && isAuthenticated && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setShowSocialDrawer(false)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-dicecho-border/60 bg-dicecho-panel shadow-2xl">
            <div className="flex items-center justify-between border-b border-dicecho-border/50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSocialDrawerTab("friends")}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
                    socialDrawerTab === "friends"
                      ? "bg-dicecho-primary/25 text-white"
                      : "text-dicecho-muted hover:bg-white/10 hover:text-white"
                  )}
                >
                  好友
                  {friendRequestCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] text-white">
                      {friendRequestCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSocialDrawerTab("messages")}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
                    socialDrawerTab === "messages"
                      ? "bg-dicecho-primary/25 text-white"
                      : "text-dicecho-muted hover:bg-white/10 hover:text-white"
                  )}
                >
                  私信与邀请
                  {socialBadges.total > 0 && (
                    <span className="ml-1.5 rounded-full bg-dicecho-primary px-1.5 py-0.5 text-[10px] text-white">
                      {socialBadges.total}
                    </span>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowSocialDrawer(false)}
                className="rounded-lg p-1.5 text-dicecho-muted transition-colors hover:bg-white/10 hover:text-white"
                aria-label="关闭好友与私信抽屉"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
              <Suspense fallback={<LazyTabFallback />}>
                {socialDrawerTab === "friends" ? (
                  <Friends
                    currentUser={
                      currentUserId
                        ? {
                            id: currentUserId,
                            nickname: userNickname,
                            bio: userBio,
                            user_code: userCode || undefined,
                            created_at: userCreatedAt || "",
                            is_vip: isVip,
                            avatar_url: userAvatar,
                          }
                        : null
                    }
                    onOpenDirectMessage={(profile) => {
                      setSocialDrawerTab("messages");
                      window.setTimeout(() => {
                        window.dispatchEvent(
                          new CustomEvent("runtable:open-direct-message", {
                            detail: { userId: profile.id },
                          })
                        );
                      }, 0);
                    }}
                  />
                ) : (
                  <Messages
                    currentUserId={currentUserId}
                    myCharacters={myCharacters}
                    initialInviteToken={pendingInviteToken}
                    onLoginRequest={requestLogin}
                    onJoinRoom={(roomId, charId, password, isRestoring, inv) => {
                      setShowSocialDrawer(false);
                      onJoinRoom(roomId, charId, password, isRestoring, inv);
                    }}
                    onInviteTokenHandled={() => {
                      setPendingInviteToken(null);
                      const url = new URL(window.location.href);
                      url.searchParams.delete("room_invite");
                      window.history.replaceState(null, "", url);
                      void socialBadges.refresh();
                    }}
                  />
                )}
              </Suspense>
            </div>
          </aside>
        </div>
      )}

    </div>
  );
};
