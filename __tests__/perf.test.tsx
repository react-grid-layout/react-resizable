import React from 'react';
import {render, fireEvent, act} from '@testing-library/react';
import Resizable from '../lib/Resizable';
import ResizableBox from '../lib/ResizableBox';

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
        for (let i = 1; i <= 50; i++) {
          fireEvent.mouseMove(document, {clientX: i, clientY: i});
        }
        fireEvent.mouseUp(document, {clientX: 50, clientY: 50});
      });
      expect(gbcr).not.toHaveBeenCalled();
      gbcr.mockRestore();
    }
    expect(onResize).toHaveBeenCalled();
  });

  test('ResizableBox avoids mid-drag React re-renders and commits once on stop', () => {
    const renderSpy = jest.spyOn(ResizableBox.prototype, 'render');
    const onResize = jest.fn();
    const onResizeStop = jest.fn();

    const {container} = render(
      <ResizableBox width={200} height={150} resizeHandles={['se']} onResize={onResize} onResizeStop={onResizeStop}>
        <div className="content">child</div>
      </ResizableBox>,
    );

    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;
    const rendersAfterMount = renderSpy.mock.calls.length;

    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    for (let i = 1; i <= 100; i++) {
      act(() => { fireEvent.mouseMove(document, {clientX: i, clientY: i * 2}); });
    }
    // DOM updated live every move with zero React re-renders
    expect(box.style.width).toBe('300px');
    expect(box.style.height).toBe('350px');
    expect(renderSpy.mock.calls.length - rendersAfterMount).toBe(0);
    expect(onResize).toHaveBeenCalledTimes(100);

    // Commits once on stop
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

    // First drag
    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 40, clientY: 20});
      fireEvent.mouseUp(document, {clientX: 40, clientY: 20});
    });
    expect(box).toHaveStyle({width: '240px', height: '120px'});

    // Second drag must start from 240x120, not reset to 200x100
    act(() => {
      fireEvent.mouseDown(handle, {clientX: 0, clientY: 0});
      fireEvent.mouseMove(document, {clientX: 20, clientY: 10});
      fireEvent.mouseUp(document, {clientX: 20, clientY: 10});
    });
    expect(box).toHaveStyle({width: '260px', height: '130px'});
  });

  test('mid-drag prop width/height change reconciles direct DOM write', () => {
    const {container, rerender} = render(
      <ResizableBox width={100} height={100} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    const box = container.firstChild as HTMLElement;
    const handle = container.querySelector('.react-resizable-handle-se') as HTMLElement;

    act(() => { fireEvent.mouseDown(handle, {clientX: 0, clientY: 0}); });
    act(() => { fireEvent.mouseMove(document, {clientX: 50, clientY: 50}); });
    expect(box).toHaveStyle({width: '150px', height: '150px'});

    rerender(
      <ResizableBox width={120} height={130} resizeHandles={['se']}>
        <div />
      </ResizableBox>,
    );
    expect(box).toHaveStyle({width: '120px', height: '130px'});

    act(() => { fireEvent.mouseUp(document, {clientX: 50, clientY: 50}); });
    expect(box).toHaveStyle({width: '120px', height: '130px'});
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
