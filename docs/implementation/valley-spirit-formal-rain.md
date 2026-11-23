# 谷灵：正式世界原生降雨记录

> **历史实施记录（截至 `ddcca4e`，旧路线）。** 下文保留原实现、限制及验证证据；原有流程与「当前」「下一步」仅指旧阶段，不是后续开发或提测的依赖。新路线以[谷灵设计](../world-upgrade/GUARDIAN.md)和[阶段交付](valley-spirit-delivery.md)为准；历史记录不授予真实模型或生产写入权限。

这是默认关闭的开发底座，不接入正式候选、天气公开授权、模型或落果执行。仅在显式启用的正式 SQLite 存档中，从同一世界真实运行的原天气规则边界记录降雨。原天气仍只有晴／雨，继续按旧规则赋值，未修改天气概率、时间、作物或行为。

采用时不从当前下雨反推开端。启用后只记录实际观察到的晴转雨；遇到同一世界后续真实雨转晴才关闭。暂停或模拟草稿不生成证据。记录使用独立的原生正式世界 ID 和实际起止分钟；不构造 MVP ID，仅保存最近 64 条已结束事实，超出窗口不能凭天气或旧年鉴重建。读取只返回已提交且匹配世界与编号的闭合记录。

记录与世界同事务提交；时钟推进必须带同一实际引擎草稿的本地边界证明。直接篡改、克隆带记录的草稿、通过普通提交移除记录、回拨已提交世界、未知版本或默认关闭状态下开启已采用存档均不继续；SQLite 失败回滚，未提交边界不对读取可见。不能检测从系统外部把整个可信数据库替换为一致旧备份，此机制不等于跨数据库防回退。正式运行入口、授权投影、调度与 G2 仍未接入；未提测。

An internal, explicit `sealed-formal-closed-rain-objective` read on the genuine
sealed Formal owner takes one read-only SQLite snapshot for the exact world,
commit revision and pinned native episode. It returns only a stable
world/episode source reference, the observed start and close, source digest,
and separately the current head revision/minute. The same retained source can
be rechecked under a later head. The native provenance window contains at most
64 closed episodes by count, not a promised number of days. An unknown, open,
pre-adoption, or no longer retained episode is reported as missing; an unknown
or inconsistent schema is unavailable and never rewritten. Current rain/sun,
forecasts, MVP climate, and the G1 review grant cannot supply a missing fact.
The read assumes the owned world store's native commit custody, not resistance
to an out-of-band whole-save rewrite. It has no disclosure authority, model
transport, route, writer, or ordinary startup hook.

A separate zero-effect temporary Formal fixture may pin one world and an
independent Ed25519 key for **offline weather preparation only**. Its seal
allows the native Formal rain store without any G2 effect key, effect schema
or G1 grant; pre-existing sealed archives are unchanged and not migrated.
A bounded journal pins one retained closed-rain source per fixture and accepts
only its exact signed allow/revoke epochs within a bounded game-time window.
One SQLite snapshot ties the current grant and the retained native source
digest to a minimal packet of versions, world/source IDs and observed start
and close. Stale versions, wrong scope/source, expiry and missing evidence
are unavailable. Neither preparing nor revoking a packet creates transport,
account admission, disclosure, model, or publication authority.

A distinct two-key fixture can additionally prepare the same minimal packet
while the exact Formal `WorldStore` holds the owner lease. The borrowed reader
opens its own physical read-only connection and never releases the store lease.
A detached second signature binds the current source authorization, account
scope and fixture-pinned account fingerprint, original quota handle's run, and
exact policy for at most five minutes of wall time. That fingerprint is not
provider-account attestation. A source revocation invalidates both gates.
This check does not update the quota ledger, create a request, authorize
transport, resolve an unknown handoff, or grant publication. Existing
single-key preparation fixtures do not acquire this capability.

An explicitly opened synthetic-only lane can exercise that boundary on the
actual offline Formal resident runtime's original quota handle. It requires a
separate, synthetic-domain account signature; a preparation signature never
upgrades. Waiting residents and unknown requests veto the weather lane before
the handoff. A same-file durable source marker, written only after verifying
both signatures and then checked again immediately before the quota handoff,
prevents retries of the same source after a new signature, run or fixture-side
quota registry. The handoff target is compiled-in memory. Failure after the
source marker conservatively consumes the opportunity without implying it was
sent; uncertain handoffs retain the quota's hold or unknown record. Completion
requires an explicit synthetic receipt. This is not a provider call, a live
account qualification, a durable public yearbook, or protection against an
out-of-band rollback of all authoritative files.

A separate private audit row records the exact fields handed to the compiled
memory sink and the allowance versions and digests, only after a real memory
confirmation and a matching canonical quota completion for the original run.
Usage is the synthetic ledger's counted units, not provider billing. A current
handle can recheck the paired completion; a reopened handle reports only a
locally recorded status and does not return the historical packet or reissue
a request. A consumed opportunity without this row proves no settlement.
The world-side audit and the quota ledger are separate transactions: if the
quota settles but the audit write fails, the result is audit-unavailable, not
an invitation to retry, infer success, or recreate a historical witness.

An explicitly reviewed three-key fixture may turn a currently paired-verified
memory audit into one private, deterministic closed-rain sentence. The exact
same live handle verifies the source epoch and both time windows, and an
independent third key signs the exact rendered digest, source, packet and audit.
It does not make a second dispatch, include model-authored prose or infer
hourly readings, temperature, humidity or residents' reactions. The reviewed
text exists only in that handle, disappears on revoke, failure, expiry or
close, and is never restored from a reopened audit or shown on an ordinary
player surface.

The explicit v2 historical verifier is separate from a normally reopened
handle. While the original local stores are quiescent, it acquires existing
leases without creating stores or locks and reads the world, original account
registry and quota ledger without writing their data or creating WAL/SHM
files. It requires the recorded original file and directory identities, exact
policy and original clean run's request claim, exact completed usage, and no
recovery entry. Only a status is returned: it never restores a draft, returns
the payload, or dispatches. A v1 witness remains locally recorded only.
This local custody check does not detect an out-of-band coordinated rollback
of all authoritative files.
