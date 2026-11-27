import api from '../lib/axios'
import { extractErrorMessage, handleAuthFailure } from '../lib/local-api'
import type { JobsResponse, JobDetails, DashboardStats } from '../types'

/**
 * Fetch dashboard stats
 */
export const fetchDashboardStats = async (serverPort: number): Promise<DashboardStats> => {
  const response = await fetch(`http://127.0.0.1:${serverPort}/dashboard/stats`)
  if (!response.ok) {
    const errorData = await response.json().catch(() => null)
    const errorMessage = extractErrorMessage(errorData, 'Failed to fetch dashboard stats')
    throw new Error(errorMessage)
  }
  return response.json()
}

/**
 * Fetch jobs with optional filters and pagination
 */
export const fetchJobs = async (params?: {
  state?: string
  mode?: string
  stream_id?: string
  board_id?: string
  medium_id?: string
  standard_id?: string
  subject_id?: string
  search?: string
  limit?: number
  cursor?: string
}): Promise<JobsResponse> => {
  const { data } = await api.get<JobsResponse>('/jobs', { params })
  return data
}

/**
 * Fetch job details by ID
 */
export const fetchJobDetails = async (jobId: string, serverPort: number): Promise<JobDetails> => {
  const response = await fetch(`http://127.0.0.1:${serverPort}/jobs/${jobId}`)
  if (!response.ok) {
    const errorData = await response.json().catch(() => null)
    const errorMessage = extractErrorMessage(errorData, 'Failed to fetch job details')
    throw new Error(errorMessage)
  }
  return response.json()
}

/**
 * Create a new job with file upload
 */
export const createJob = async (formData: FormData): Promise<{ job_id: string }> => {
  try {
    const serverInfo = await window.api.getServerInfo()
    if (serverInfo?.port) {
      // The orchestrator uses this token to check marker topics against the content service.
      // Do not set Content-Type: the browser adds the multipart boundary for FormData.
      const token = await window.api.getAuthToken()
      const headers: HeadersInit = {}
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const response = await fetch(`http://127.0.0.1:${serverInfo.port}/jobs`, {
        method: 'POST',
        headers,
        body: formData
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => null)
        const errorMessage = extractErrorMessage(errorData, 'Failed to create job')
        throw new Error(errorMessage)
      }
      return response.json()
    }
    throw new Error('Server not available')
  } catch (error) {
    throw error
  }
}

/**
 * Upload to an existing job
 */
export const uploadFilesToServer = async (jobId: string): Promise<{ message: string }> => {
  try {
    const serverInfo = await window.api.getServerInfo()
    if (serverInfo?.port) {
      const token = await window.api.getAuthToken()
      const headers: HeadersInit = {}
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const response = await fetch(`http://127.0.0.1:${serverInfo.port}/jobs/${jobId}/upload`, {
        method: 'POST',
        headers
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => null)
        // Sign out only when our token has genuinely expired; upstream also
        // returns 498 for a valid token sent to the wrong environment.
        const signedOut = await handleAuthFailure(response.status, token)
        if (signedOut) {
          throw new Error('Your session has expired. Please log in again.')
        }
        if (response.status === 401 || response.status === 498) {
          throw new Error(
            'The upload service rejected the session token. Check that VITE_API_BASE ' +
              'and the upload URL point at the same environment.'
          )
        }
        const errorMessage = extractErrorMessage(errorData, 'Failed to upload to job')
        throw new Error(errorMessage)
      }
      return response.json()
    }
    throw new Error('Server not available')
  } catch (error) {
    throw error
  }
}

/**
 * Rerun an existing job
 */
export const rerunJob = async (jobId: string): Promise<{ job_id: string }> => {
  const { data } = await api.post<{ job_id: string }>(`/jobs/${jobId}/rerun`)
  return data
}

/**
 * Fetch a report for a job
 */
export const fetchReport = async (reportUrl: string, serverPort: number): Promise<string> => {
  const fullUrl = `http://127.0.0.1:${serverPort}${reportUrl}`
  const response = await fetch(fullUrl)
  if (!response.ok) {
    const errorData = await response.json().catch(() => null)
    const errorMessage = extractErrorMessage(errorData, 'Failed to fetch report')
    throw new Error(errorMessage)
  }
  return response.text()
}

/**
 * Fetch logs for a stage
 */
export const fetchStageLogs = async (
  logPath: string,
  serverPort: number
): Promise<{ content: string }> => {
  const response = await fetch(`http://127.0.0.1:${serverPort}/logs?path=${logPath}`)
  if (!response.ok) {
    const errorData = await response.json().catch(() => null)
    const errorMessage = extractErrorMessage(errorData, 'Failed to fetch logs')
    throw new Error(errorMessage)
  }
  return response.json()
}
