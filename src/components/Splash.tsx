/**
 * Splash — 부트 스플래시(B3·B5, D2에서 새 토큰·풀뷰포트로 재작성).
 * 로딩: phase(engine|downloading|loading) 문구 + 스피너.
 * 에러: error(엔진 시작 실패) | modelError(모델 준비 실패) + 재시도 버튼.
 * 참조 JSX의 CSS-var·shadow-window는 폐기(HANDOFF §4). 무채색 중심.
 */

const FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export type SplashPhase = "engine" | "downloading" | "loading";

interface SplashProps {
  phase?: SplashPhase;
  error?: boolean;
  modelError?: boolean;
  onRetry?: () => void;
}

/** 로고 마크(사이드바와 동일 언어, 크게). */
function Logo() {
  return (
    <div className="mx-auto mb-5 flex h-8 w-8 items-center justify-center gap-1">
      <span className="h-5 w-2.5 rounded-r-3 bg-accent" />
      <span className="h-5 w-2.5 rounded-r-3 bg-t-score-gray" />
    </div>
  );
}

const LOADING_TEXT: Record<SplashPhase, { t: string; s: string }> = {
  downloading: {
    t: "모델을 다운로드하는 중…",
    s: "최초 실행 시 임베딩 모델(약 500MB)을 내려받습니다. 잠시 걸릴 수 있어요.",
  },
  loading: { t: "모델을 로딩하는 중…", s: "임베딩 모델을 메모리에 올리는 중입니다." },
  engine: { t: "엔진을 시작하는 중…", s: "잠시만 기다려 주세요." },
};

export default function Splash({ phase = "engine", error, modelError, onRetry }: SplashProps) {
  const isErr = error || modelError;
  const err = modelError
    ? {
        t: "모델 준비 실패",
        s: "임베딩 모델을 내려받지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.",
      }
    : {
        t: "엔진 시작 실패",
        s: "엔진이 제한 시간 내에 응답하지 않았습니다. 다시 시도해 주세요.",
      };
  const load = LOADING_TEXT[phase];

  return (
    <div
      className="flex h-screen w-screen items-center justify-center bg-t-bg text-t-text"
      style={{ fontFamily: FONT_STACK }}
    >
      <div className="max-w-sm px-10 text-center">
        <Logo />
        {!isErr ? (
          <>
            <div className="flex items-center justify-center gap-2">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-t-border-2 border-t-accent" />
              <span className="text-t-15 font-semibold text-t-text">{load.t}</span>
            </div>
            <p className="mt-2 text-t-13 leading-relaxed text-t-text-2">{load.s}</p>
          </>
        ) : (
          <>
            <div className="text-t-15 font-semibold text-t-text">{err.t}</div>
            <p className="mt-2 text-t-13 leading-relaxed text-t-text-2">{err.s}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 rounded-r-8 bg-accent px-5 py-2.5 text-t-13 font-semibold text-white hover:brightness-95"
              >
                다시 시도
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
