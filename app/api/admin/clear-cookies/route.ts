// app/api/admin/clear-cookies/route.ts
// WHAT: Utility endpoint to forcefully clear all admin cookies
// WHY: Help users recover from stale cookie issues

import { NextResponse } from 'next/server'
import { clearSessionCookies } from '@/lib/auth/sessionCookie'
import { error as logError, info as logInfo } from '@/lib/logger'

export async function POST(request: Request) {
  try {
    const response = NextResponse.json({ 
      success: true, 
      message: 'All admin cookies cleared. Please login again.' 
    })

    clearSessionCookies(response, request.headers.get('host'))

    logInfo('Cleared the session cookies', { context: 'admin-clear-cookies' })

    return response
  } catch (error) {
    logError('Error clearing cookies', { context: 'admin-clear-cookies' }, error instanceof Error ? error : new Error(String(error)))
    return NextResponse.json({ 
      success: false, 
      error: 'Failed to clear cookies' 
    }, { status: 500 })
  }
}

export async function GET(request: Request) {
  return POST(request)
}
