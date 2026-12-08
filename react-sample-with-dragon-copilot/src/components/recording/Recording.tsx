import { Spinner, Tooltip } from "@fluentui/react-components";
import { useEffect, useRef, useState } from "react";
import "../../App.css";
import { useAuthContext } from "../../context/auth-context";
import { getDragonService, type RecordingMode, dragon } from "../../services/dragon-service";
import { setMicrophoneStateAndConfirm } from "../../services/microphone-transition";
import "./Recording.css";

type MicrophoneState = ReturnType<typeof dragon.microphone.getMicrophoneState>;
type MicrophoneAction = "dictation" | "standby" | "off" | "ambient";

const actionLabels: Record<MicrophoneAction, string> = {
  dictation: "Toggling dictation",
  standby: "Enabling standby",
  off: "Turning microphone off",
  ambient: "Toggling ambient recording",
};
const standbyOptions = { microphoneState: "standby", wakeUpState: "dictation" } as const;

/**
 * Component to wrap Dragon Copilot SDK recording controls and recording status.
 */
export function Recording() {
  const { authService } = useAuthContext();
  const [recordingMode, setRecordingMode] = useState<RecordingMode>(null);
  const [volume, setVolume] = useState<number>(0);
  const [processingDictation, setProcessingDictation] = useState<boolean>(false);
  const [hasMicrophone, setHasMicrophone] = useState<boolean>(false);
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const [microphoneState, setMicrophoneState] = useState<MicrophoneState | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [microphoneError, setMicrophoneError] = useState<string | null>(null);
  const pendingCommand = useRef<AbortController | null>(null);

  /**
   * Subscribe to DragonService observables to update component state accordingly.
   */
  useEffect(() => {
    const dragonService = getDragonService(authService);

    const recordingModeSub = dragonService.onRecordingModeChanged$.subscribe(setRecordingMode);
    const volumeSub = dragonService.onVolumeChanged$.subscribe(setVolume);
    const processingDictationSub = dragonService.onProcessingDictationChanged$.subscribe(setProcessingDictation);
    const hasMicrophoneSub = dragonService.onHasMicrophoneChanged$.subscribe(setHasMicrophone);
    const initializedSub = dragonService.onInitializedChanged$.subscribe(setIsInitialized);

    return () => {
      recordingModeSub.unsubscribe();
      volumeSub.unsubscribe();
      processingDictationSub.unsubscribe();
      hasMicrophoneSub.unsubscribe();
      initializedSub.unsubscribe();
      pendingCommand.current?.abort();
      pendingCommand.current = null;
    };
  }, [authService]);

  useEffect(() => {
    if (!isInitialized) {
      setMicrophoneState(null);
      return;
    }

    const updateState = () => setMicrophoneState(dragon.microphone.getMicrophoneState());
    dragon.microphone.events.addEventListener("microphoneStateChanged", updateState);
    updateState();
    return () => dragon.microphone.events.removeEventListener("microphoneStateChanged", updateState);
  }, [isInitialized]);

  const handleMicrophoneAction = async (action: MicrophoneAction) => {
    if (pendingCommand.current || (action !== "off" && !hasMicrophone) || !isInitialized) return;
    const controller = new AbortController();
    pendingCommand.current = controller;
    setPendingAction(actionLabels[action]);
    setMicrophoneError(null);
    try {
      switch (action) {
        case "standby":
          await setMicrophoneStateAndConfirm(dragon.microphone, { microphoneState: "off" }, controller.signal);
          await setMicrophoneStateAndConfirm(dragon.microphone, standbyOptions, controller.signal);
          break;
        case "off":
          await setMicrophoneStateAndConfirm(dragon.microphone, { microphoneState: "off" }, controller.signal);
          break;
        case "dictation":
          if (dragon.microphone.getMicrophoneState() === "dictation") {
            await setMicrophoneStateAndConfirm(dragon.microphone, standbyOptions, controller.signal);
          } else {
            await dragon.microphone.setMicrophoneState({ microphoneState: "dictation" });
          }
          break;
        case "ambient":
          await dragon.recording.toggleRecording({ recordingMode: "ambient" });
          break;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "The microphone command failed.";
      console.error(`${actionLabels[action]} failed:`, message);
      if (pendingCommand.current === controller) setMicrophoneError(message);
    } finally {
      if (pendingCommand.current === controller) {
        pendingCommand.current = null;
        setPendingAction(null);
      }
    }
  };

  const getShadowForRecordingMode = (recordingModeParam: string) => {
    if (recordingMode === recordingModeParam) {
      const spread = volume / 10;
      return `rgba(70, 79, 235, 0.18) 0 0 0 ${spread}px`;
    }
    return `var(--shadow4Brand)`;
  };

  const getDictationButtonShadow = () => {
    return getShadowForRecordingMode("dictation");
  };

  const getAmbientButtonShadow = () => {
    return getShadowForRecordingMode("ambient");
  };

  const dictationButtonTooltip = microphoneState === "dictation" ? "Stop dictation and enable standby" : "Start dictation";
  const ambientButtonTooltip = recordingMode === "ambient" ? "Stop ambient recording" : "Start ambient recording";
  const isStandby = isInitialized && microphoneState === "standby";
  const microphoneStateCaption = isInitialized ? microphoneState ?? "Waiting for state" : "Not initialized";

  return (
    <div className="recording">
      <div className="microphone-state" role="status" aria-atomic="true">
        Microphone state: {microphoneStateCaption}
      </div>
      {pendingAction && <div className="recording-message" role="status">{pendingAction}...</div>}
      {microphoneError && <div className="recording-message" role="alert">{microphoneError}</div>}
      <div className="recording-button-wrapper">
        <Tooltip content={dictationButtonTooltip} relationship="description">
          <button
            id="dictation-button"
            aria-label={dictationButtonTooltip}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleMicrophoneAction("dictation")}
            className={`recording-button ${microphoneState === "dictation" ? "active" : ""}`}
            style={{ boxShadow: getDictationButtonShadow() }}
            disabled={!hasMicrophone || !isInitialized || pendingAction !== null}
          >
            <svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
              <path d="M5.5 10a.5.5 0 0 0-1 0 5.5 5.5 0 0 0 5 5.48v2.02a.5.5 0 0 0 1 0v-2.02c2.8-.26 5-2.61 5-5.48a.5.5 0 0 0-1 0 4.5 4.5 0 1 1-9 0Zm7.5 0a3 3 0 0 1-6 0V5a3 3 0 0 1 6 0v5Z"></path>
            </svg>
            {processingDictation && (
              <Spinner
                className="dictation-processing-spinner"
                spinner={{ className: "dictation-processing-spinner-background" }}
                spinnerTail={{ className: "dictation-processing-spinner-tail" }}
              ></Spinner>
            )}
          </button>
        </Tooltip>
      </div>

      <div className="recording-button-wrapper">
        <Tooltip content="Reset and enable standby (stops current recording)" relationship="description">
          <button
            id="standby-button"
            aria-label="Put microphone in standby"
            aria-pressed={isStandby}
            aria-busy={pendingAction === "Enabling standby"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleMicrophoneAction("standby")}
            className={`recording-button ${isStandby ? "active" : ""}`}
            disabled={!hasMicrophone || !isInitialized || pendingAction !== null}
          >
            <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z"></path>
            </svg>
          </button>
        </Tooltip>
      </div>

      <div className="recording-button-wrapper">
        <Tooltip content={ambientButtonTooltip} relationship="description">
          <button
            id="ambient-button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleMicrophoneAction("ambient")}
            className={`recording-button ${recordingMode === "ambient" ? "active" : ""}`}
            style={{ boxShadow: getAmbientButtonShadow() }}
            disabled={!hasMicrophone || !isInitialized || pendingAction !== null}
          >
            <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 3c.38 0 .7.28.74.65l.01.1v16.5a.75.75 0 0 1-1.5.1V3.75c0-.41.34-.75.75-.75ZM8.25 6c.38 0 .7.28.75.65v10.6a.75.75 0 0 1-1.49.1V6.75c0-.41.33-.75.74-.75Zm7.5 0c.37 0 .69.28.74.65v10.6a.75.75 0 0 1-1.49.1V6.75c0-.41.33-.75.74-.75Zm-11 3c.38 0 .7.28.74.65l.01.1v4.5a.75.75 0 0 1-1.5.1v-4.6c0-.41.34-.75.75-.75Zm14.5 0c.38 0 .7.28.75.65v4.6a.75.75 0 0 1-1.5.1v-4.6c0-.41.34-.75.75-.75Z"></path>
            </svg>
          </button>
        </Tooltip>
      </div>
      <div className="recording-button-wrapper">
        <Tooltip content="Turn microphone off" relationship="description">
          <button
            id="microphone-off-button"
            aria-label="Turn microphone off"
            aria-busy={pendingAction === "Turning microphone off"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleMicrophoneAction("off")}
            className="recording-button microphone-off-button"
            disabled={!isInitialized || pendingAction !== null}
          >
            <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M6 6h12v12H6z" />
            </svg>
            <span>Mic off</span>
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
