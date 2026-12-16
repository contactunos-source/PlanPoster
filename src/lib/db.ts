import { encryptToken, decryptToken } from '@/lib/encryption';
import { getServerSupabaseClient } from '@/lib/publishGuard';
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

const serverModule = createDatabaseModule({
  encryptToken,
  decryptToken,
  getClient: getServerSupabaseClient,
});

export const {
  mapDbAccountToAccount,
  mapAccountToDbAccount,
  DatabaseService,
} = serverModule;
