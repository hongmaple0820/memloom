declare module "react" {
  export type CSSProperties = Record<string, string | number | undefined>;

  export interface ReactElement<P = Record<string, unknown>> {
    type: unknown;
    props: P;
    key: string | null;
  }

  export interface RefObject<T> {
    current: T | null;
  }

  export function createElement(
    type: unknown,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ): ReactElement;

  export function useState<S>(initialState: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useRef<T>(initialValue: T | null): RefObject<T>;
}
