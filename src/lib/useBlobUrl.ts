import { useEffect, useState } from 'react'
import { openUrl, type Media } from './media'

/** An address for showing a photo or playing a recording */
export function useBlobUrl(media?: Media) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!media) return setUrl(undefined)
    const { url, close } = openUrl(media)
    setUrl(url)
    return close
  }, [media])
  return url
}
