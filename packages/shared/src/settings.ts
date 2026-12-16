import { z } from "zod";

export const SettingsSchema = z.object({
  globalMaxParallel: z.number().int().min(1).max(32),
});

export const UpdateSettingsInput = SettingsSchema.partial();

export type Settings = z.infer<typeof SettingsSchema>;
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsInput>;
export type SettingsView = Settings & {
  readOnly: {
    dataDir: string;
    claudeBin: string;
    codexBin: string;
    claudePermissionMode: string;
    codexSandbox: string;
  };
};
