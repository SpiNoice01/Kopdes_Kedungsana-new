import type { SettingsRepository } from "../domain/settings-repository";
import { isShuAllocationValid, type KopdesSettings } from "../domain/settings";

export class UpdateSettingsUseCase {
  constructor(private readonly settingsRepository: SettingsRepository) {}

  async execute(settings: KopdesSettings): Promise<void> {
    if (!settings.id) throw new Error("Settings ID is required for update");
    if (!isShuAllocationValid(settings)) {
      throw new Error("Total persentase alokasi SHU harus tepat 100%.");
    }
    return await this.settingsRepository.updateSettings(settings);
  }
}
