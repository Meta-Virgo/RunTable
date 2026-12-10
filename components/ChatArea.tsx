import React, { useRef, useEffect, useState } from "react";
import { Log, Character, ModuleInfo, Profile } from "../types";
import { fetchProfileDetails } from "../services/profiles";
import { ChatComposer } from "./chat/ChatComposer";
import { ChatLogViewport } from "./chat/ChatLogViewport";
import { ChatUserProfileModal } from "./chat/ChatUserProfileModal";
import { notify } from "./FeedbackProvider";

interface ChatAreaProps {
  logs: Log[];
  activeChar: { name: string; role: string };
  activeCharId: string;
  characters: Character[];
  moduleInfo?: ModuleInfo;
  onSend: (
    text: string,
    recipientId?: string | null,
    type?: Log["type"],
    quote?: { id: string; content: string; charName: string }
  ) => void;
  onRollDice: (
    count: number,
    type: number,
    isSecret: boolean,
    checkInfo?: { name: string; target: number }
  ) => void;
  onShowStory: () => void;
  isKP: boolean;
  kpId: string | null;
  isVip: boolean;
  onDeleteMessage: (id: string) => void;
  onRetryMessage?: (log: Log) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoading?: boolean;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  logs,
  activeChar,
  activeCharId,
  characters,
  moduleInfo,
  onSend,
  onRollDice,
  onShowStory,
  isKP,
  kpId,
  isVip,
  onDeleteMessage,
  onRetryMessage,
  onLoadMore,
  hasMore = false,
  isLoading = false,
}) => {
  const [quoteMessage, setQuoteMessage] = useState<{
    id: string;
    content: string;
    charName: string;
  } | null>(null);

  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [profileLoadingUserId, setProfileLoadingUserId] = useState<string | null>(
    null
  );
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleTouchStart = (id: string) => {
    longPressTimerRef.current = setTimeout(() => {
      setActiveMessageId(id);
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchMove = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const logsEndRef = useRef<HTMLDivElement>(null);
  const logsContainerRef = useRef<HTMLDivElement>(null);

  const [isAutoScroll, setIsAutoScroll] = useState(true);
  const [prevScrollHeight, setPrevScrollHeight] = useState(0);

  useEffect(() => {
    if (isAutoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: "auto" });
    }
  }, [logs, isAutoScroll]);

  const handleScroll = () => {
    if (!logsContainerRef.current) return;

    const { scrollTop, scrollHeight, clientHeight } = logsContainerRef.current;
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
    setIsAutoScroll(isNearBottom);

    if (scrollTop < 20 && hasMore && onLoadMore && !isLoading) {
      setPrevScrollHeight(scrollHeight);
      onLoadMore();
    }
  };

  useEffect(() => {
    if (logsContainerRef.current && prevScrollHeight > 0 && !isLoading) {
      const newScrollHeight = logsContainerRef.current.scrollHeight;
      const heightDiff = newScrollHeight - prevScrollHeight;
      if (heightDiff > 0) {
        logsContainerRef.current.scrollTop = heightDiff;
        setPrevScrollHeight(0);
      }
    }
  }, [logs, isLoading]);

  const openUserProfile = async (userId?: string | null) => {
    if (!userId || profileLoadingUserId) return;

    setProfileLoadingUserId(userId);
    try {
      const { data, error } = await fetchProfileDetails(userId);

      if (error || !data) {
        notify("用户信息加载失败，请稍后重试", { tone: "error" });
        return;
      }

      setSelectedProfile(data as Profile);
    } finally {
      setProfileLoadingUserId(null);
    }
  };

  return (
    <>
      <ChatLogViewport
        logs={logs}
        characters={characters}
        isKP={isKP}
        hasMore={hasMore}
        isLoading={isLoading}
        logsContainerRef={logsContainerRef}
        logsEndRef={logsEndRef}
        activeMessageId={activeMessageId}
        profileLoadingUserId={profileLoadingUserId}
        onScroll={handleScroll}
        onOpenUserProfile={openUserProfile}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchMove}
        onQuoteMessage={setQuoteMessage}
        onClearActiveMessage={() => setActiveMessageId(null)}
        onDeleteMessage={onDeleteMessage}
        onRetryMessage={onRetryMessage}
      />

      <ChatComposer
        logs={logs}
        activeChar={activeChar}
        activeCharId={activeCharId}
        characters={characters}
        moduleInfo={moduleInfo}
        isKP={isKP}
        kpId={kpId}
        isVip={isVip}
        quoteMessage={quoteMessage}
        onSend={onSend}
        onRollDice={onRollDice}
        onShowStory={onShowStory}
        onClearQuote={() => setQuoteMessage(null)}
        onMessageSent={() => setActiveMessageId(null)}
      />

      <ChatUserProfileModal
        profile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
      />
    </>
  );
};
