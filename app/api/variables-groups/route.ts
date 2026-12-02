// app/api/variables-groups/route.ts
// WHAT: Manage Editor variable groups used to render clicker/manual from a single source.
// WHY: Decouple Editor UI from hard-coded categories; allow admin-defined grouping, ordering, and optional KPI headers.

import { NextRequest, NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getDb } from '@/lib/db'
import { requireAdmin } from '@/lib/apiGuards'
import { getAdminUser } from '@/lib/auth'
import { info as logInfo, warn as logWarn } from '@/lib/logger'

export const runtime = 'nodejs'

interface VariableGroupDoc {
  _id?: string
  groupOrder: number
  chartId?: string
  titleOverride?: string
  variables?: string[] // variable names in order (optional for special groups)
  specialType?: 'report-content' // Special group without variables (controls Report Content block)
  visibleInClicker?: boolean
  visibleInManual?: boolean
  createdAt?: string
  updatedAt?: string
  clickerSetId?: string // stored as string for deterministic matching
  deletedAt?: string // ISO time of the soft delete (security-embargo issue 14)
  deletedBy?: string // admin user id, never an e-mail
}

// WHAT: The condition every read, upsert and clone of groups adds: not soft-deleted.
// WHY: A delete marks groups (deletedAt) instead of removing them, so a wrong delete
//     is undone with one $unset of deletedAt on the same documents.
const NOT_DELETED = { deletedAt: { $exists: false } } as const

const COLLECTION = 'variablesGroups'
const CLICKER_SETS_COLLECTION = 'clickerSets'

async function ensureDefaultClickerSet(db: any) {
  let def = await db.collection(CLICKER_SETS_COLLECTION).findOne({ isDefault: true })
  if (!def) {
    const now = new Date().toISOString()
    const insert = await db.collection(CLICKER_SETS_COLLECTION).insertOne({
      name: 'Default Clicker',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    })
    def = { _id: insert.insertedId, name: 'Default Clicker', isDefault: true, createdAt: now, updatedAt: now }
  }
  return def
}

function normalizeClickerSetIdToString(input: any): string | null {
  if (input === undefined || input === null) return null
  if (typeof input === 'string' && input.trim().length > 0) return input.trim()
  if (ObjectId.isValid(input)) return String(input)
  return null
}

export async function GET(req: NextRequest) {
  try {
    const db = await getDb()
    const url = new URL(req.url)
    const clickerSetIdParam = url.searchParams.get('clickerSetId')

    const defaultSet = await ensureDefaultClickerSet(db)
    const hasExplicitSet = clickerSetIdParam !== null && clickerSetIdParam.trim().length > 0
    const clickerSetFilterStr = hasExplicitSet
      ? normalizeClickerSetIdToString(clickerSetIdParam)
      : String(defaultSet?._id)

    if (!clickerSetFilterStr) {
      return NextResponse.json({ success: false, error: 'clickerSetId is required' }, { status: 400 })
    }

    const clickerSetFilterObjId = ObjectId.isValid(clickerSetFilterStr) ? new ObjectId(clickerSetFilterStr) : null

    // Backfill legacy groups (no clickerSetId) into default set
    if (!hasExplicitSet) {
      const missingCount = await db.collection(COLLECTION).countDocuments({ clickerSetId: { $exists: false } })
      if (missingCount > 0 && defaultSet?._id) {
        await db.collection(COLLECTION).updateMany(
          { clickerSetId: { $exists: false } },
          { $set: { clickerSetId: String(defaultSet._id) } }
        )
      }
    }

    const matchFilter = hasExplicitSet
      ? {
          $or: [
            { clickerSetId: clickerSetFilterStr },
            ...(clickerSetFilterObjId ? [{ clickerSetId: clickerSetFilterObjId }] : []),
          ],
        }
      : {
          $or: [
            { clickerSetId: String(defaultSet?._id) },
            { clickerSetId: defaultSet?._id },
            { clickerSetId: { $exists: false } },
          ],
        }

    const groups = await db.collection<VariableGroupDoc>(COLLECTION)
      .find({ ...matchFilter, ...NOT_DELETED })
      .sort({ groupOrder: 1 })
      .toArray()

    return NextResponse.json({ success: true, groups })
  } catch (e) {
    console.error('❌ variables-groups GET failed', e)
    return NextResponse.json({ success: false, error: 'Failed to fetch variable groups' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  // SECURITY (messmass#386): mutations are admin-only (callers: admin clicker
  // manager); GET stays open for the page-password event editor.
  const __denied = await requireAdmin()
  if (__denied) return __denied

  try {
    const db = await getDb()
    const body = await req.json()
    const now = new Date().toISOString()
    const clickerSetIdStr = normalizeClickerSetIdToString(body?.clickerSetId ?? body?.group?.clickerSetId)
    if (!clickerSetIdStr) {
      return NextResponse.json({ success: false, error: 'clickerSetId is required' }, { status: 400 })
    }
    const clickerSetObjId = ObjectId.isValid(clickerSetIdStr) ? new ObjectId(clickerSetIdStr) : null
    const clickerSetExists = clickerSetObjId ? await db.collection(CLICKER_SETS_COLLECTION).findOne({ _id: clickerSetObjId }) : null
    if (!clickerSetExists) {
      return NextResponse.json({ success: false, error: 'clickerSetId does not exist' }, { status: 400 })
    }

    if (body?.seedDefault) {
      // Seed per-clicker-set defaults (no cross-set coupling)
      const existingCount = await db.collection(COLLECTION).countDocuments({
        $or: [
          { clickerSetId: clickerSetIdStr },
          { clickerSetId: clickerSetObjId }
        ],
        ...NOT_DELETED,
      })
      if (existingCount === 0) {
        const seed: VariableGroupDoc[] = [
          { groupOrder: 1, chartId: 'all-images-taken', titleOverride: undefined, variables: ['remoteImages','hostessImages','selfies'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 2, chartId: undefined, titleOverride: undefined, variables: ['remoteFans','stadium'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 3, chartId: undefined, titleOverride: undefined, variables: ['female','male'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 4, chartId: undefined, titleOverride: undefined, variables: ['genAlpha','genYZ','genX','boomer'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 5, chartId: undefined, titleOverride: undefined, variables: ['merched','jersey','scarf','flags','baseballCap','other'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 6, chartId: undefined, titleOverride: undefined, variables: ['approvedImages','rejectedImages'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 7, chartId: undefined, titleOverride: undefined, variables: ['visitQrCode','visitShortUrl','socialVisit','visitWeb','eventValuePropositionVisited','eventValuePropositionPurchases'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
          { groupOrder: 8, chartId: undefined, titleOverride: undefined, variables: ['eventAttendees','eventResultHome','eventResultVisitor'], visibleInClicker: true, visibleInManual: true, createdAt: now, updatedAt: now, clickerSetId: clickerSetIdStr },
        ]
        await db.collection(COLLECTION).insertMany(seed as any)
      }
      const groups = await db.collection(COLLECTION).find({
        $or: [
          { clickerSetId: clickerSetIdStr },
          { clickerSetId: clickerSetObjId }
        ],
        ...NOT_DELETED,
      }).sort({ groupOrder: 1 }).toArray()
      return NextResponse.json({ success: true, groups })
    }

    // Upsert a single group
    const group = body?.group as VariableGroupDoc
    if (!group || typeof group.groupOrder !== 'number') {
      return NextResponse.json({ success: false, error: 'Invalid group payload' }, { status: 400 })
    }

    // Validation: either a special group OR a variables array
    const isSpecial = group.specialType === 'report-content'
    if (!isSpecial && !Array.isArray(group.variables)) {
      return NextResponse.json({ success: false, error: 'Group must include variables[] unless specialType is set' }, { status: 400 })
    }

    const filter = {
      groupOrder: group.groupOrder,
      $or: [
        { clickerSetId: clickerSetIdStr },
        { clickerSetId: clickerSetObjId }
      ]
    } as any
    const setDoc: Partial<VariableGroupDoc> = {
      groupOrder: group.groupOrder,
      chartId: group.chartId || undefined,
      titleOverride: group.titleOverride || undefined,
      variables: Array.isArray(group.variables) ? group.variables : undefined,
      specialType: group.specialType === 'report-content' ? 'report-content' : undefined,
      visibleInClicker: group.visibleInClicker !== undefined ? group.visibleInClicker : true,
      visibleInManual: group.visibleInManual !== undefined ? group.visibleInManual : true,
      clickerSetId: clickerSetIdStr,
      updatedAt: now,
    }
    // Re-saving a soft-deleted group restores it (the delete is only a mark).
    await db.collection(COLLECTION).updateOne(
      filter,
      { $set: setDoc, $setOnInsert: { createdAt: now }, $unset: { deletedAt: '', deletedBy: '' } },
      { upsert: true }
    )
    const saved = await db.collection(COLLECTION).findOne(filter)
    return NextResponse.json({ success: true, group: saved })
  } catch (e) {
    console.error('❌ variables-groups POST failed', e)
    return NextResponse.json({ success: false, error: 'Failed to save variable group' }, { status: 500 })
  }
}

function refuse(reason: 'missing_set' | 'unknown_set' | 'bad_group_order', status: number, error: string) {
  logWarn('variables_groups.delete_refused', { context: 'variables-groups', reason })
  return NextResponse.json({ success: false, error }, { status })
}

// WHAT: Soft delete of one group or of every group of ONE existing clicker set.
// WHY: security-embargo issue 14. Without a clickerSetId this ran deleteMany({}) on every
//     clicker and manual layout of every event, and a non-hex id built a filter that also
//     matched every legacy group with no set ({ clickerSetId: null }). Now a delete needs a
//     24-hex id of an existing set, never builds a null or empty filter, and only marks
//     the groups (deletedAt), so it can be undone.
export async function DELETE(req: NextRequest) {
  const __denied = await requireAdmin()
  if (__denied) return __denied

  try {
    const db = await getDb()
    const url = new URL(req.url)
    const raw = url.searchParams.get('clickerSetId')?.trim() ?? ''
    if (!/^[0-9a-f]{24}$/i.test(raw)) return refuse('missing_set', 400, 'clickerSetId is required')
    const oid = new ObjectId(raw)
    const str = oid.toHexString()

    const groupOrderParam = url.searchParams.get('groupOrder')
    let groupOrder: number | null = null
    if (groupOrderParam !== null) {
      if (!/^-?\d+$/.test(groupOrderParam.trim())) return refuse('bad_group_order', 400, 'Invalid groupOrder')
      groupOrder = Number.parseInt(groupOrderParam, 10)
    }

    const set = await db.collection(CLICKER_SETS_COLLECTION).findOne({ _id: oid }, { projection: { _id: 1 } })
    if (!set) return refuse('unknown_set', 404, 'Clicker set not found')

    const user = await getAdminUser()
    const base = { $or: [{ clickerSetId: str }, { clickerSetId: oid }], ...NOT_DELETED }
    const mark = { $set: { deletedAt: new Date().toISOString(), deletedBy: user?.id ? String(user.id) : 'unknown' } }
    const result = groupOrder !== null
      ? await db.collection(COLLECTION).updateOne({ ...base, groupOrder }, mark)
      : await db.collection(COLLECTION).updateMany(base, mark)

    logInfo('variables_groups.soft_deleted', {
      context: 'variables-groups', clickerSetId: str, groupOrder, count: result.modifiedCount, userId: user?.id ?? null,
    })
    return NextResponse.json({ success: true, deletedCount: result.modifiedCount })
  } catch (e) {
    console.error('❌ variables-groups DELETE failed', e)
    return NextResponse.json({ success: false, error: 'Failed to delete variable groups' }, { status: 500 })
  }
}
