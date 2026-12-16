import { describe, expect, jest, test } from '@jest/globals';
import BaseAccessory from '../../src/accessory/BaseAccessory';
import { configureRotationSpeed, enumToPercentageProperty, integerToPercentageProperty } from '../../src/accessory/characteristic/RotationSpeed';
import { TuyaDeviceSchemaMode, TuyaDeviceSchemaType, TuyaDeviceSchemaEnumProperty, TuyaDeviceSchemaIntegerProperty } from '../../src/device/TuyaDevice';

describe('configureRotationSpeed', () => {
  test('maps four-level fan_speed_percent values to HomeKit percentages', async () => {
    let rawLevel = 1;
    let getHandler: () => number = () => 0;
    let setHandler: (value: number) => Promise<void> = async () => undefined;
    const characteristic = {
      onGet: jest.fn((handler: () => number) => {
        getHandler = handler;
        return characteristic;
      }),
      onSet: jest.fn((handler: (value: number) => Promise<void>) => {
        setHandler = handler;
        return characteristic;
      }),
      updateValue: jest.fn(() => characteristic),
      setProps: jest.fn(() => characteristic),
    };
    const service = {
      getCharacteristic: jest.fn(() => characteristic),
    };
    const sendCommands = jest.fn(async () => undefined);
    const accessory = {
      Characteristic: { RotationSpeed: 'RotationSpeed' },
      getStatus: jest.fn(() => ({ code: 'fan_speed_percent', value: rawLevel })),
      sendCommands,
      log: { debug: jest.fn() }
    } as unknown as BaseAccessory;
    const schema = {
      code: 'fan_speed_percent',
      mode: TuyaDeviceSchemaMode.READ_WRITE,
      type: TuyaDeviceSchemaType.Integer,
      property: { min: 1, max: 4, scale: 0, step: 1, unit: '' },
    };

    configureRotationSpeed(accessory, service as never, schema);

    expect(characteristic.setProps).toHaveBeenCalledWith({ minValue: 0, maxValue: 100, minStep: 25, unit: '%' });
    expect(characteristic.updateValue).toHaveBeenCalledWith(25);
    expect([1, 2, 3, 4].map(level => {
      rawLevel = level;
      return getHandler();
    })).toEqual([25, 50, 75, 100]);

    const cases = [[1, 1], [25, 1], [37, 1], [38, 2], [49, 2], [50, 2], [74, 3], [75, 3], [99, 4], [100, 4]];
    for (const [percent, level] of cases) {
      await setHandler(percent);
      expect(sendCommands).toHaveBeenLastCalledWith(
        [{ code: 'fan_speed_percent', value: level }],
        true,
      );
    }

    await setHandler(0);
    expect(sendCommands).toHaveBeenCalledTimes(cases.length);

    configureRotationSpeed(accessory, service as never, { ...schema, code: 'fan_speed' });
    await setHandler(49);
    expect(sendCommands).toHaveBeenLastCalledWith([{ code: 'fan_speed', value: 1 }], true);
  });
});

describe('convert property', () => {
  test('integerToPercentageProperty no changes', () => {
    const property = { min: 1, max: 100, step: 1, scale: 0, unit: '%' } as unknown as TuyaDeviceSchemaIntegerProperty;
    expect(integerToPercentageProperty(property)).toEqual({ minValue: 0, maxValue: 100, minStep: 1, unit: '%' });
  });

  test('integerToPercentageProperty returns 25% steps for 1..4 levels', () => {
    const property = { min: 1, max: 4, step: 1, scale: 0, unit: '' } as unknown as TuyaDeviceSchemaIntegerProperty;
    expect(integerToPercentageProperty(property)).toEqual({ minValue: 0, maxValue: 100, minStep: 25, unit: '%' });
  });

  test('integerToPercentageProperty returns 33.3% steps for 0..3 levels', () => {
    const property = { min: 0, max: 3, step: 1, scale: 0, unit: '' } as unknown as TuyaDeviceSchemaIntegerProperty;
    expect(integerToPercentageProperty(property)).toEqual({ minValue: 0, maxValue: 100, minStep: 33.3, unit: '%' });
  });

  test('enumToPercentageProperty returns 25% steps for 4 enum values', () => {
    const property = { range: ['low', 'medium', 'high', 'auto'] } as unknown as TuyaDeviceSchemaEnumProperty;
    expect(enumToPercentageProperty(property, false)).toEqual({ minValue: 0, maxValue: 100, minStep: 25, unit: '%' });
  });

  test('enumToPercentageProperty returns 25% steps for 5 enum values(including stop code)', () => {
    const property = { range: ['stop', 'low', 'medium', 'high', 'auto'] } as unknown as TuyaDeviceSchemaEnumProperty;
    expect(enumToPercentageProperty(property, true)).toEqual({ minValue: 0, maxValue: 100, minStep: 25, unit: '%' });
  });

});
