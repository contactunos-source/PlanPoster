import { encryptToken, decryptToken } from '@/lib/encryption';
import { createDatabaseModule } from '@/lib/dbCore';

export {
  DEFAULT_WORKSPACE_ID,
  mapDbPostToPost,
  mapPostToDbPost,
  getAuthoritativeAvatar,
  getResolvedUserId,
  invalidateUserWorkspaceCaches,
  getUserWorkspaceId,
  getUserAccessibleWorkspaceIds,
} from '@/lib/dbCore';

const serverModule = createDatabaseModule({ encryptToken, decryptToken });

export const {
  mapDbAccountToAccount,
  mapAccountToDbAccount,
  DatabaseService,
} = serverModule;
