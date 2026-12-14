import React from "react";
import "@livekit/components-styles";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
} from "@livekit/components-react";

export interface VoiceRoomShellProps {
  token: string | null;
  serverUrl?: string;
  microphoneEnabled: boolean;
  isPageHidden: boolean;
  onConnected: () => void;
  onReconnecting: () => void;
  onDisconnected: (reason: string) => void;
  onError: (message: string) => void;
  children: React.ReactNode;
}

export const VoiceRoomShell: React.FC<VoiceRoomShellProps> = ({
  token,
  serverUrl,
  microphoneEnabled,
  isPageHidden,
  onConnected,
  onReconnecting,
  onDisconnected,
  onError,
  children,
}) => {
  return (
    <LiveKitRoom
      token={token || undefined}
      serverUrl={serverUrl}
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
        microphoneEnabled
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
        onConnected();
      }}
      onDisconnected={() => {
        if (isPageHidden) {
          onReconnecting();
          return;
        }

        onDisconnected("语音连接已断开，正在尝试保持当前房间连接。");
      }}
      onError={(error) => {
        console.error("LiveKit Error:", error);
        onError(error.message || "语音房间连接异常");
      }}
    >
      {children}
      {token && (
        <>
          <RoomAudioRenderer />
          <StartAudio label="点击开启声音" />
        </>
      )}
    </LiveKitRoom>
  );
};
