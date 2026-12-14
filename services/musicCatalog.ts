import { supabase } from "../supabase";

export type MusicSourceType = 0 | 2;
export type MusicInputType = "song" | "playlist";

const getMusicProxyEndpoint = async (params: Record<string, string>) => {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  if (!supabaseUrl) return null;

  const query = new URLSearchParams(params).toString();
  const headers: Record<string, string> = {};
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (anonKey) {
    headers.apikey = anonKey;
  }

  try {
    const { data } = await supabase.auth.getSession();
    const accessToken = data?.session?.access_token;
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  } catch (error) {
    console.warn("Unable to read Supabase session for music proxy:", error);
  }

  return {
    url: `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/music-proxy?${query}`,
    headers,
  };
};

const fetchFromMusicProxy = async <T>(
  name: string,
  params: Record<string, string>,
  parse: (data: any) => T
) => {
  const proxy = await getMusicProxyEndpoint(params);
  if (!proxy) {
    throw new Error("Music proxy endpoint is not configured");
  }

  const response = await fetch(proxy.url, { headers: proxy.headers });
  if (!response.ok) {
    throw new Error(`Music catalog fetch failed via ${name}: HTTP ${response.status}`);
  }
  return parse(await response.json());
};

export const parseMusicSource = (source?: string | null) => {
  if (!source) return { id: "", type: 2 as MusicSourceType };

  if (source.startsWith("s:")) {
    return { id: source.substring(2), type: 2 as MusicSourceType };
  }

  if (source.startsWith("p:")) {
    return { id: source.substring(2), type: 0 as MusicSourceType };
  }

  const match = source.match(/id=(\d+)/);
  if (match) {
    return {
      id: match[1],
      type: source.includes("playlist") ? 0 : (2 as MusicSourceType),
    };
  }

  if (/^\d+$/.test(source)) {
    return { id: source, type: 2 as MusicSourceType };
  }

  return { id: "", type: 2 as MusicSourceType };
};

export const parseMusicInput = (value: string) => {
  const match = value.match(/id=(\d+)/);

  if (value.includes("playlist")) {
    return {
      inputUrl: match ? match[1] : value,
      musicType: "playlist" as MusicInputType,
    };
  }

  if (value.includes("song")) {
    return {
      inputUrl: match ? match[1] : value,
      musicType: "song" as MusicInputType,
    };
  }

  return { inputUrl: value };
};

export const formatMusicSource = (
  inputUrl: string,
  musicType: MusicInputType
) => {
  const match = inputUrl.match(/id=(\d+)/);
  const id = match ? match[1] : inputUrl;

  if (!id.trim()) return "";

  return `${musicType === "playlist" ? "p" : "s"}:${id}`;
};

export async function fetchSongDetails(songIds: string[]) {
  if (songIds.length === 0) return [];

  const joinedIds = songIds.join(",");
  return fetchFromMusicProxy(
    "supabase-music-proxy-song-detail",
    {
      action: "song-detail",
      ids: joinedIds,
    },
    (data: any) => data.songs || []
  );
}

export async function fetchPlaylistDetails(playlistId: string) {
  return fetchFromMusicProxy(
    "supabase-music-proxy-playlist",
    {
      action: "playlist-detail",
      id: playlistId,
    },
    (data: any) => ({
      tracks: data.playlist?.tracks || [],
      trackIds: data.playlist?.trackIds || [],
    })
  );
}

export async function fetchPlayableSongUrl(songId: string) {
  try {
    const url = await fetchFromMusicProxy(
      "supabase-music-proxy-player-url",
      {
        action: "player-url",
        id: songId,
      },
      (data: any) => data.data?.[0]?.url || ""
    );

    if (url) return url.replace(/^http:/, "https:");
  } catch (error) {
    console.warn("Unable to fetch playable song URL via music proxy:", error);
  }

  return `https://music.163.com/song/media/outer/url?id=${songId}.mp3`;
}
