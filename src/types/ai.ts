import type { DaxRecipeName, FieldRef, SlotVisualType } from './blueprint';

export type AiProviderPresetId =
  | 'deepseek'
  | 'qwen'
  | 'kimi'
  | 'zhipu'
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'custom';

export interface AiProviderPreset {
  id: AiProviderPresetId;
  label: string;
  protocol: 'openai' | 'anthropic';
  defaultBaseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  hint: string;
}

export interface AiConfig {
  enabled: boolean;
  presetId: AiProviderPresetId;
  protocol: 'openai' | 'anthropic';
  baseUrl: string;
  apiKey: string;
  model: string;
}

export type BlueprintPatchOp =
  | { op: 'set_theme'; themeId: string }
  | { op: 'rename_project'; projectName: string }
  | { op: 'rename_page'; pageIndex: number; displayName: string }
  | { op: 'add_page'; templateId: string; displayName: string }
  | { op: 'remove_page'; pageIndex: number }
  | { op: 'toggle_slot'; pageIndex: number; slotKey: string; visible: boolean }
  | {
      op: 'update_slot';
      pageIndex: number;
      slotKey: string;
      changes: {
        title?: string;
        subtitle?: string;
        visualType?: SlotVisualType;
        measure?: string;
        category?: FieldRef;
        series?: FieldRef;
        y?: FieldRef[];
        formatOverride?: string;
      };
    }
  | {
      op: 'add_measure';
      name: string;
      recipe: DaxRecipeName;
      args: Record<string, unknown>;
      formatString?: string;
      displayFolder?: string;
      description?: string;
    };

export interface AiPatchProposal {
  id: string;
  summary: string;
  operations: BlueprintPatchOp[];
  rawReply?: string;
  validationErrors?: string[];
}
