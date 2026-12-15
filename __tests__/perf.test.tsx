import React from 'react';
import {render, fireEvent, act} from '@testing-library/react';
import Resizable from '../lib/Resizable';
import ResizableBox from '../lib/ResizableBox';
import type {ResizeCallbackData} from '../lib/propTypes';

describe('performance ratchets and direct-DOM invariants', () => {
  test('zero handle getBoundingClientRect calls during se/s/e resizes', () => {
    const onResize = jest.fn();
    const {container} = render(
      <Resizable width={100} height={100} resizeHandles={['se', 's', 'e']} onResize={onResize}>
        <div style={{width: 100, height: 100}} />
      </Resizable>,
    );

    for (const axis of ['se', 's', 'e'] as const) {
      const handle = container.querySelector(`.react-resizable-handle-${axis}`) as HTMLElement;
      const gbcr = jest.spyOn(handle, 'getBoundingClientRect');
      act(() => {
        fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
        for (let i = 1; i <= 50; i++) fireEvent.mouseMove(document, {clientX: i, clientY: i});
        fireEvent.mouseUp(document, {clientX: 50, clientY: 50});
      });
      expect(gbcr).not.toHaveBeenCalled();
      gbcr.mockRestore();
    }
    expect(onResize).toHaveBeenCalled();
  });

  test('ResizableBox avoids mid-drag React re-renders and commits once on stop', () => {
    const renderSpy = jest.spyOn(ResizableBox.prototype, 'render');
    const onResizeStart = jest.fn();
    const onResize = jest.fn();
    const onResizeStop = jest.fn();

    const {container} = render(
      <ResizableBox
        width={200}
        height={150}
        resizeHandles={['se']}
        onResizeStart={onResizeStart}
        onResize={onResize}
        onResizeStop={onResizeStop}
      >
        <div className="content">child</div>
      </ResizableBox>,
    );

    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;
    const rendersAfterMount = renderSpy.mock.calls.length;

    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    expect(onResizeStart).toHaveBeenCalledTimes(1);
    for (let i = 1; i <= 100; i++) {
      act(() => { fireEvent.mouseMove(document, {clientX: i, clientY: i * 2}); });
    }
    expect(box.style.width).toBe('300px');
    expect(box.style.height).toBe('350px');
    expect(renderSpy.mock.calls.length - rendersAfterMount).toBe(0);
    expect(onResize).toHaveBeenCalledTimes(100);

    act(() => { fireEvent.mouseUp(document, {clientX: 100, clientY: 200}); });
    expect(renderSpy.mock.calls.length - rendersAfterMount).toBe(1);
    expect(box.style.width).toBe('300px');
    expect(box.style.height).toBe('350px');
    expect(onResizeStop).toHaveBeenCalledTimes(1);

    renderSpy.mockRestore();
  });

  test('consecutive ResizableBox drags accumulate from state and preserve lockAspectRatio', () => {
    const {container} = render(
      <ResizableBox width={200} height={100} lockAspectRatio resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;

    // Non-2:1 delta (42, 16) projects onto w=2h at exact 240x120
    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 42, clientY: 16});
      fireEvent.mouseUp(document, {clientX: 42, clientY: 16});
    });
    expect(box).toHaveStyle({width: '240px', height: '120px'});

    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 21, clientY: 8});
      fireEvent.mouseUp(document, {clientX: 21, clientY: 8});
    });
    expect(box).toHaveStyle({width: '260px', height: '130px'});
  });

  test('single-axis e handle commits state on stop so a second drag accumulates', () => {
    const {container} = render(
      <ResizableBox width={100} height={100} resizeHandles={['e']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-e') as HTMLElement;

    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 50, clientY: 0});
      fireEvent.mouseUp(document, {clientX: 50, clientY: 0});
    });
    expect(box).toHaveStyle({width: '150px', height: '100px'});

    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 10, clientY: 0});
      fireEvent.mouseUp(document, {clientX: 10, clientY: 0});
    });
    expect(box).toHaveStyle({width: '160px', height: '100px'});
  });

  test('mid-drag prop width/height change reconciles direct DOM write even when matching last VDOM', () => {
    const {container, rerender} = render(
      <ResizableBox width={100} height={100} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;

    // First drag commits React state/VDOM to 150x150 while props remain 100x100
    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 50, clientY: 50});
      fireEvent.mouseUp(document, {clientX: 50, clientY: 50});
    });
    expect(box).toHaveStyle({width: '150px', height: '150px'});

    // Second drag writes 180x180 directly, then parent sets props to 150x150 (same as VDOM!)
    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    act(() => { fireEvent.mouseMove(document, {clientX: 30, clientY: 30}); });
    expect(box).toHaveStyle({width: '180px', height: '180px'});

    rerender(
      <ResizableBox width={150} height={150} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    expect(box).toHaveStyle({width: '150px', height: '150px'});

    act(() => { fireEvent.mouseUp(document, {clientX: 30, clientY: 30}); });
    expect(box).toHaveStyle({width: '150px', height: '150px'});
  });

  test('mid-drag parent prop updates preserve lastSize delta base (PR #255 parity)', () => {
    const seen: number[] = [];
    function SnappingParent() {
      const [w, setW] = React.useState(100);
      return (
        <ResizableBox
          width={w}
          height={100}
          resizeHandles={['e']}
          onResize={(_e: React.SyntheticEvent, data: ResizeCallbackData) => {
            seen.push(data.size.width);
            setW(Math.round(data.size.width / 10) * 10);
          }}
        >
          <div />
        </ResizableBox>
      );
    }

    const {container} = render(<SnappingParent />);
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-e') as HTMLElement;

    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    for (let i = 1; i <= 10; i++) {
      act(() => { fireEvent.mouseMove(document, {clientX: i * 3, clientY: 0}); });
    }
    act(() => { fireEvent.mouseUp(document, {clientX: 30, clientY: 0}); });
    expect(seen.at(-1)).toBe(130);
    expect(box).toHaveStyle({width: '130px', height: '100px'});
  });

  test('axis flipped to none or active handle removed mid-drag flushes direct DOM size to state', () => {
    const {container, rerender} = render(
      <ResizableBox width={100} height={100} axis="both" resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    let handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;

    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    act(() => { fireEvent.mouseMove(document, {clientX: 50, clientY: 50}); });
    expect(box).toHaveStyle({width: '150px', height: '150px'});

    rerender(
      <ResizableBox width={100} height={100} axis="none" resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    act(() => { fireEvent.mouseUp(document, {clientX: 50, clientY: 50}); });

    rerender(
      <ResizableBox width={100} height={100} axis="both" resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 5, clientY: 5});
      fireEvent.mouseUp(document, {clientX: 5, clientY: 5});
    });
    expect(box).toHaveStyle({width: '155px', height: '155px'});

    // Also verify removing the active handle mid-drag flushes direct DOM size to state
    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    act(() => { fireEvent.mouseMove(document, {clientX: 25, clientY: 25}); });
    expect(box).toHaveStyle({width: '180px', height: '180px'});
    rerender(
      <ResizableBox width={100} height={100} axis="both" resizeHandles={['e']}>
        <div />
      </ResizableBox>,
    );
    expect(box).toHaveStyle({width: '180px', height: '180px'});
    const eHandle = container.querySelector('.react-resizable-handle-e') as HTMLElement;
    act(() => {
      fireEvent.mouseDown(eHandle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 10, clientY: 0});
      fireEvent.mouseUp(document, {clientX: 10, clientY: 0});
    });
    expect(box).toHaveStyle({width: '190px', height: '180px'});
  });

  test('zero-move click on undersized box does not resize to minConstraints', () => {
    const {container} = render(
      <ResizableBox width={10} height={10} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;

    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseUp(document, {clientX: 0, clientY: 0});
    });
    expect(box).toHaveStyle({width: '10px', height: '10px'});
  });

  test('lockAspectRatio under binding maxConstraints matches controlled Resizable parity', () => {
    const {container: boxContainer} = render(
      <ResizableBox width={200} height={100} lockAspectRatio maxConstraints={[260, 1000]} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = boxContainer.firstChild as HTMLElement;
    const boxHandle = boxContainer.querySelector('.react-resizable-handle-se') as HTMLElement;

    function Controlled() {
      const [sz, setSz] = React.useState({width: 200, height: 100});
      return (
        <Resizable
          width={sz.width}
          height={sz.height}
          lockAspectRatio
          maxConstraints={[260, 1000]}
          resizeHandles={['se']}
          onResize={(_e: React.SyntheticEvent, d: ResizeCallbackData) => setSz(d.size)}
        >
          <div style={{width: sz.width, height: sz.height}} />
        </Resizable>
      );
    }
    const {container: ctrlContainer} = render(<Controlled />);
    const ctrlDiv = ctrlContainer.firstChild as HTMLElement;
    const ctrlHandle = ctrlContainer.querySelector('.react-resizable-handle-se') as HTMLElement;

    const moves: [number, number][] = [[40, 20], [100, 50], [120, 10], [0, 0]];
    for (const h of [boxHandle, ctrlHandle]) {
      act(() => { fireEvent.mouseDown(h, {clientX: 0, clientY: 0}); });
      for (const [x, y] of moves) {
        act(() => { fireEvent.mouseMove(document, {clientX: x, clientY: y}); });
      }
      act(() => { fireEvent.mouseUp(document, {clientX: 0, clientY: 0}); });
    }
    expect(parseFloat(box.style.width)).toBeCloseTo(parseFloat(ctrlDiv.style.width), 4);
    expect(parseFloat(box.style.height)).toBeCloseTo(parseFloat(ctrlDiv.style.height), 4);
  });

  test('Resizable merges parent style prop with child style prop', () => {
    const {container} = render(
      <Resizable width={100} height={100} {...({style: {backgroundColor: 'red'}} as any)}>
        <div style={{color: 'blue'}} />
      </Resizable>,
    );
    const div = container.firstChild as HTMLElement;
    expect(div.style.backgroundColor).toBe('red');
    expect(div.style.color).toBe('blue');
  });

  test('resizeHandler returns stable cached function references across renders', () => {
    const ref = React.createRef<Resizable>();
    const {rerender} = render(
      <Resizable width={100} height={100} resizeHandles={['se', 'nw']} ref={ref}>
        <div />
      </Resizable>,
    );
    const h1 = ref.current!.resizeHandler('onResize', 'se');
    const h2 = ref.current!.resizeHandler('onResizeStart', 'nw');
    rerender(
      <Resizable width={120} height={140} resizeHandles={['se', 'nw']} ref={ref}>
        <div />
      </Resizable>,
    );
    expect(ref.current!.resizeHandler('onResize', 'se')).toBe(h1);
    expect(ref.current!.resizeHandler('onResizeStart', 'nw')).toBe(h2);
  });
});
