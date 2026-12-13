import { Injectable } from '@angular/core';
import { ok, type ApiResult } from '@core/api/api-error';
import type {
  TestFile,
  TestFileLimits,
  TestFileLimitsRequest,
  TestFilesPage,
} from '@core/api/types';
import { SectionStore } from './section-store';
import type { SettingsSummary } from './settings-summary';

/** The Test files page, with `canEdit` for what only an admin changes: the limits. */
export type TestFilesView = TestFilesPage & { readonly canEdit: boolean };

/**
 * The state of the Test files section: the team's library, its limits and the history. Anyone allowed into Ahoy adds,
 * replaces and removes a file; only an admin changes the limits (`canEdit`). Every command reads the page again. 0 AIU.
 */
@Injectable()
export class TestFilesStore extends SectionStore<TestFilesView> {
  protected readonly section = 'test_files' as const;

  protected async read(): Promise<ApiResult<TestFilesView>> {
    const result = await this.api.getTestFiles();
    return result.ok
      ? ok({ ...result.value, canEdit: result.value.canEditLimits })
      : result;
  }

  protected tell(summary: SettingsSummary, page: TestFilesView): void {
    summary.testFilesRead(page);
  }

  /** Adds a file, or replaces the one of the same name. */
  put(
    name: string,
    description: string,
    fictional: boolean,
    file: Blob
  ): Promise<ApiResult<TestFile>> {
    return this.reloadAfter(
      this.api.putTestFile(name, description, fictional, file)
    );
  }

  /** Removes a file; evaluations that used it keep their copies. */
  remove(name: string): Promise<ApiResult<null>> {
    return this.reloadAfter(this.api.deleteTestFile(name));
  }

  /** Sets the size limits (admins). */
  setLimits(body: TestFileLimitsRequest): Promise<ApiResult<TestFileLimits>> {
    return this.reloadAfter(this.api.updateTestFileLimits(body));
  }

  /** The bytes of a file, to save. */
  download(
    file: Pick<TestFile, 'name' | 'mediaType'>
  ): Promise<ApiResult<Blob>> {
    return this.api.getTestFile(file);
  }
}
