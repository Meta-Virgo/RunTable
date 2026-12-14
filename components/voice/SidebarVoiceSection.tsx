import React from "react";
import { Mic, MicOff } from "lucide-react";
import {
  useLocalParticipant,
  useParticipants,
  useIsSpeaking,
} from "@livekit/components-react";
import { cn } from "../UI";
import { notify } from "../FeedbackProvider";

const VoiceIndicatorContent: React.FC<{ participant: any }> = ({
  participant,
}) => {
  const isSpeaking = useIsSpeaking(participant);

  return (
    <div className="absolute -top-1 -right-1 z-20">
      <div
        className={cn(
          "w-3 h-3 rounded-full border-2 border-slate-900 transition-colors",
          isSpeaking ? "bg-green-500 animate-pulse" : "bg-slate-600"
        )}
      />
    </div>
  );
};

export const SidebarVoiceIndicator: React.FC<{ name: string }> = ({ name }) => {
  const participants = useParticipants();
  const participant = participants.find(
    (p) => p.name === name || p.identity === name
  );

  if (!participant) {
    return (
      <div className="absolute -top-1 -right-1 z-20">
        <div className="w-3 h-3 rounded-full border-2 border-slate-900 transition-colors bg-slate-600" />
      </div>
    );
  }

  return <VoiceIndicatorContent participant={participant} />;
};

export const SidebarVoiceControls: React.FC<{ isOpen: boolean }> = ({
  isOpen,
}) => {
  const { localParticipant, isMicrophoneEnabled: enabled } =
    useLocalParticipant();

  const handleToggle = async () => {
    try {
      await localParticipant.setMicrophoneEnabled(!enabled, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    } catch (error: any) {
      console.error("Microphone toggle error:", error);
      if (
        error.name === "NotAllowedError" ||
        error.name === "PermissionDeniedError" ||
        error.message?.includes("Permission denied") ||
        error.message?.includes("device") ||
        error.message?.includes("权限")
      ) {
        notify("无法开启麦克风：权限被拒绝。", { tone: "warning" });
      } else {
        notify("麦克风开启失败: " + (error.message || "未知错误"), {
          tone: "error",
        });
      }
    }
  };

  return (
    <button
      onClick={handleToggle}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-colors group border",
        enabled
          ? "bg-dicecho-primary/15 text-white border-dicecho-primary/35"
          : "text-rose-300 hover:text-white hover:bg-white/10 border-transparent",
        !isOpen && "justify-center"
      )}
    >
      {enabled ? (
        <Mic
          size={20}
          className={cn(
            "transition-colors",
            enabled ? "text-dicecho-primary" : "text-rose-400"
          )}
        />
      ) : (
        <MicOff
          size={20}
          className={cn(
            "transition-colors",
            enabled ? "text-dicecho-primary" : "text-rose-400"
          )}
        />
      )}
      {isOpen && (
        <span className="font-medium text-sm">
          {enabled ? "麦克风已开" : "麦克风已关"}
        </span>
      )}
    </button>
  );
};
