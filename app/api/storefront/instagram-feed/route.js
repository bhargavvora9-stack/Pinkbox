import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 900;

const isInstagramPermalink = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'instagram.com' || url.hostname === 'www.instagram.com');
  } catch {
    return false;
  }
};

const isSecureMediaUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export async function GET() {
  const accessToken = String(process.env.INSTAGRAM_ACCESS_TOKEN || '').trim();
  if (!accessToken) {
    return NextResponse.json(
      { connected: false, posts: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const configuredVersion = String(process.env.INSTAGRAM_GRAPH_API_VERSION || 'v27.0').trim();
  const versionParts = configuredVersion.startsWith('v') ? configuredVersion.slice(1).split('.') : [];
  const apiVersion = versionParts.length === 2 && versionParts.every((part) => part !== '' && Number.isInteger(Number(part))) ? configuredVersion : 'v27.0';
  const url = new URL('https://graph.instagram.com/' + apiVersion + '/me/media');
  url.searchParams.set('fields', 'id,caption,media_type,media_url,permalink,thumbnail_url,timestamp');
  url.searchParams.set('limit', '6');

  try {
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + accessToken },
      next: { revalidate: 900 },
    });
    if (!response.ok) {
      return NextResponse.json(
        { connected: false, posts: [] },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const payload = await response.json();
    const posts = (Array.isArray(payload?.data) ? payload.data : [])
      .filter((item) => ['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM'].includes(String(item.media_type || '').toUpperCase()))
      .map((item) => {
        const mediaType = String(item.media_type || '').toUpperCase();
        const imageUrl = mediaType === 'VIDEO' ? (item.thumbnail_url || item.media_url) : (item.media_url || item.thumbnail_url);
        return {
          id: String(item.id || ''),
          caption: String(item.caption || '').trim().slice(0, 180),
          mediaType,
          imageUrl: isSecureMediaUrl(imageUrl) ? imageUrl : null,
          permalink: isInstagramPermalink(item.permalink) ? item.permalink : null,
          timestamp: item.timestamp || null,
        };
      })
      .filter((item) => item.id && item.imageUrl && item.permalink)
      .slice(0, 6);

    return NextResponse.json(
      { connected: posts.length > 0, posts },
      { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' } },
    );
  } catch {
    return NextResponse.json(
      { connected: false, posts: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
