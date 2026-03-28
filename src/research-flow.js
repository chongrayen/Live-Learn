import { buildResearchArtifacts } from "./research-artifacts.js";
import { renderVisualStudyPack } from "./visual-renderer.js";

export async function runResearchFlow({
  topic,
  originalRequestText,
  learningContext,
  tinyfishClient,
  notesStore,
  visualAssetStore,
  sessionScope,
  assistantStyle,
  signal,
  onRunId,
  onEvent
}) {
  const research = await tinyfishClient.researchTopic(topic, learningContext, {
    signal,
    assistantStyle,
    onRunId,
    onEvent
  });

  if (assistantStyle?.id) {
    research.assistantStyle = assistantStyle.id;
  }

  const warnings = [];
  let renderedVisuals = [];

  try {
    renderedVisuals = await renderVisualStudyPack(topic, research.visuals);
    const uploadedAssets = await visualAssetStore.uploadVisualAssets(topic, renderedVisuals);
    research.visualAssets = uploadedAssets;
  } catch (error) {
    console.error(`Visual rendering/upload failed for "${topic}": ${error.message}`);
    warnings.push(`Visual pack warning: I returned the notes, but I could not fully render or upload the PDF/JPEG visuals yet. ${error.message}`);
  }

  const artifacts = buildResearchArtifacts({
    topic,
    originalRequestText,
    learningContext,
    research
  });

  try {
    await notesStore.saveResearchNote({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId,
      topic,
      originalRequestText,
      learningContext,
      research,
      artifacts
    });
  } catch (error) {
    console.error(`Notes storage failed for "${topic}": ${error.message}`);
    warnings.push(`Storage warning: ${error.message}`);
  }

  return {
    research,
    renderedVisuals,
    artifacts,
    warnings
  };
}
