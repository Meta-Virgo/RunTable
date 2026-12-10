import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ensureMicrophonePermission,
  getVoiceParticipantName,
  requestVoiceToken,
} from "../services/livekit";
import type { Character } from "../types";
import {
  buildVoiceConnectedState,
  buildVoiceConnectingState,
  buildVoiceDisconnectedState,
  buildVoiceIdleState,
  buildVoiceReconnectingState,
  buildVoiceRequestingState,
  buildVoiceRuntimeErrorState,
  buildVoiceSetupErrorState,
  getVoiceSetupErrorMessage,
  type RoomVoiceState,
  type VoiceMode,
} from "./roomSessionModel";

interface UseRoomVoiceSessionOptions {
  roomType: "text" | "voice";
  currentRoomId: string | null;
  activeCharId: string;
  userNickname: string;
  characters: Character[];
  voiceAccessToken?: string;
}

export function useRoomVoiceSession({
  roomType,
  currentRoomId,
  activeCharId,
  userNickname,
  characters,
  voiceAccessToken,
}: UseRoomVoiceSessionOptions) {
  const [state, setState] = useState<RoomVoiceState>(buildVoiceIdleState);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("full");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [micRetryNonce, setMicRetryNonce] = useState(0);

  const participantName = useMemo(
    () => getVoiceParticipantName(activeCharId, userNickname, characters),
    [activeCharId, characters, userNickname]
  );

  useEffect(() => {
    if (roomType !== "voice" || !currentRoomId || !voiceAccessToken) {
      setState(buildVoiceIdleState());
      setVoiceMode("full");
      setVoiceNotice(null);
      return;
    }

    let cancelled = false;

    const setupVoiceSession = async () => {
      setState(buildVoiceRequestingState());
      setVoiceNotice(null);

      let nextVoiceMode: VoiceMode = "full";
      let micDegradeNotice: string | null = null;

      try {
        await ensureMicrophonePermission();
        if (cancelled) return;
      } catch (micError) {
        if (cancelled) return;
        // Graceful degradation: allow joining the voice room in listen-only mode
        // even when microphone permission is denied or no audio input device exists.
        nextVoiceMode = "listen-only";
        micDegradeNotice = `${getVoiceSetupErrorMessage(micError)} 已自动降级为仅收听模式。`;
        console.warn("voice microphone unavailable, falling back to listen-only", {
          roomId: currentRoomId,
          activeCharId,
          message: micDegradeNotice,
        });
      }

      try {
        const token = await requestVoiceToken({
          accessToken: voiceAccessToken,
          roomId: currentRoomId,
          activeCharId,
          participantName,
        });
        if (cancelled) return;

        setVoiceMode(nextVoiceMode);
        setVoiceNotice(micDegradeNotice);
        setState(buildVoiceConnectingState(token));
      } catch (error) {
        if (cancelled) return;

        const message = getVoiceSetupErrorMessage(error);
        console.error(error);
        console.warn("voice setup failed", {
          roomId: currentRoomId,
          activeCharId,
          message,
        });
        setVoiceMode("full");
        setVoiceNotice(null);
        setState(buildVoiceSetupErrorState(message));
      }
    };

    void setupVoiceSession();

    return () => {
      cancelled = true;
    };
  }, [
    activeCharId,
    currentRoomId,
    micRetryNonce,
    participantName,
    roomType,
    voiceAccessToken,
  ]);

  const markConnected = useCallback(() => {
    setState((previous) => buildVoiceConnectedState(previous.token));
  }, []);

  const markReconnecting = useCallback(() => {
    setState((previous) => buildVoiceReconnectingState(previous.token));
  }, []);

  const markDisconnected = useCallback((message: string) => {
    setState((previous) => buildVoiceDisconnectedState(previous.token, message));
  }, []);

  const markError = useCallback((message: string) => {
    setState((previous) => buildVoiceRuntimeErrorState(previous.token, message));
  }, []);

  const retryMicrophone = useCallback(() => {
    setMicRetryNonce((count) => count + 1);
  }, []);

  return {
    token: state.token,
    voiceConnectionStatus: state.voiceConnectionStatus,
    voiceError: state.voiceError,
    voiceMode,
    microphoneEnabled: voiceMode === "full",
    voiceNotice,
    actions: {
      markConnected,
      markReconnecting,
      markDisconnected,
      markError,
      retryMicrophone,
    },
  };
}
