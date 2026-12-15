import os
import sys
lib_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib')
if lib_path not in sys.path:
	sys.path.append(lib_path)


import re
import time
from gateway_addon import Device, Action
from .matter_property import MatterProperty

#from .matter_util import xy_to_hex, uncamel, number_to_boolean_list, clusters_to_ignore, hsv_to_hex

#from matter_server.common.helpers.util import dataclass_from_dict,dataclass_to_dict,create_attribute_path_from_attribute
#from matter_server.common.helpers.util import create_attribute_path_from_attribute

try:
    from matter_server.common.helpers.util import dataclass_from_dict,dataclass_to_dict
    #from matter_server.common.models.api_command import APICommand
    from matter_server.common.models import APICommand
    #from matter_server.common.models.message import CommandMessage
    from matter_server.common.models import CommandMessage
    #from matter_server.common.json_utils import CHIPJSONDecoder, CHIPJSONEncoder
    #from matter_server.vendor.chip.clusters import Objects as clusters
except Exception as ex:
    print("caught error loading matter_server parts: " + str(ex))
    

#import chip.clusters.Objects as cluster_details
from chip.clusters import Objects as clusters

from .matter_util import * # This also imports clusters_to_ignore list

import traceback


# For TimeSynchronization
import tzdata
from zoneinfo import ZoneInfo
from datetime import timezone, datetime, timedelta




#
# DEVICE
#


class MatterDevice(Device):
    """Matter device type."""

    def __init__(self, adapter, device_id, node, my_pairing_code=None):
        """
        Initialize the object.
        adapter -- the Adapter managing this device
        """

        Device.__init__(self, adapter, device_id)

        #print("\nin MatterDevice init\n")
        self.id = device_id
        self._id = device_id
        self.name = device_id
        self.adapter = adapter
        #self.DEBUG = adapter.DEVICE_DEBUG
        self.DEBUG = adapter.DEBUG
        if self.DEBUG:
            print("\nin MatterDevice init\n")
        self.title = 'Matter device'
        self.description = 'A Matter device'
        self._type = [] # holds capabilities
        self.added_actions = []

        self.attribute_code_list = []
        self.attributes = None

        #self.blur_is_relevant = False #  does it make sense to create a data blur property for this device?

        self.data_mute = False
        self.data_blur = 'Off'
        self.blur_seconds = 0
        self.data_blur_options =       ['Off','1 minute','2 minutes','5 minutes','10 minutes','15 minutes','30 minutes','1 hour'];
        self.data_blur_option_seconds = [0    ,60        ,120        ,300        ,600         ,900         ,1800        , 3600   ];


        self.timesync_endpoint_id = None

        self.my_pairing_code = my_pairing_code

        # Improve device title
        try:
            better_title = ""
            if 'attributes_list' in node:

                for endpoint_name in node['attributes_list']:
                    if 'BasicInformation.Attributes.ProductName' in node['attributes_list'][endpoint_name]:
                        better_title = str(node['attributes_list'][endpoint_name]['BasicInformation.Attributes.ProductName'])

                    if len(better_title) < 5 and 'BasicInformation.Attributes.VendorName' in node['attributes_list'][endpoint_name]:
                        better_title = str(node['attributes_list'][endpoint_name]['BasicInformation.Attributes.VendorName'])

                    if len(better_title) > 5:
                        self.title = better_title
        except Exception as ex:
            if self.DEBUG:
                print("device: caught error generating better device title: ", ex)
                print(traceback.format_exc())

        self.node = node
        if not 'node_id' in node:
            if self.DEBUG:
                print("\n\nERROR: DEVICE: no node_id in node data! Aborting device creation\n\n")
            return False
        self.node_id = node['node_id'] # Matter node ID number (integer)
        if self.DEBUG:
            print("Device: self.node_id: ", self.node_id)


        

        if 'data_mute' in self.adapter.persistent_data['nodez'][device_id]:
            self.data_mute = bool(self.adapter.persistent_data['nodez'][device_id]['data_mute'])
        if 'data_blur' in self.adapter.persistent_data['nodez'][device_id] and str(self.adapter.persistent_data['nodez'][device_id]['data_blur']) in self.data_blur_options:
            self.data_blur = str(self.adapter.persistent_data['nodez'][device_id]['data_blur'])
            self.blur_seconds = int(self.data_blur_option_seconds[ self.data_blur_options.index(self.data_blur) ])
        if self.DEBUG:
            print("Device: self.data_mute: ", self.data_mute)
            print("Device: self.blur_seconds: ", self.blur_seconds)
        

        # Only save actually useful attribute data in the persistent data.
        if not device_id in list(self.adapter.persistent_data['nodez'].keys()):
            self.adapter.persistent_data['nodez'][device_id] = {
                                                        'node_id':node['node_id'],
                                                        'thing_id':device_id,
                                                        'attributes':{}
                                                    }
            self.adapter.should_save = True
        
        

        self.update_from_node(node)

        #if str(device_id) in self.adapter.persistent_data['nodez'] and 'blur_is_relevant' in self.adapter.persistent_data['nodez'][str(device_id)]:
        #    self.blur_is_relevant = bool(self.adapter.persistent_data['nodez'][str(device_id)]['blur_is_relevant'])




    def reparse_node(self):
        if self.DEBUG:
            print("Device: in reparse_node")
        if self.node:
            self.update_from_node(self.node)
            return True
        return False

    def update_from_node(self, node):
        if self.DEBUG:
            print("Device: in update_from_node")
        device_id = self.id

        # TODO: if this is a complete node, then self.node should be updated with it

        try:
            supported_attributes = {
                'BasicInformation.Attributes.VendorName':{ # Vendor name
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},    
                'BasicInformation.Attributes.ProductName':{ # Product name
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},   
                'BasicInformation.Attributes.UniqueID':{ # Unique ID
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},
                'BasicInformation.Attributes.HardwareVersion':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'integer', 
                    'multipleOf':1},
                'BasicInformation.Attributes.HardwareVersionString':{ # Hardware version string
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},
                'BasicInformation.Attributes.SoftwareVersionString':{ # Software version string
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'}, 
                'BasicInformation.Attributes.SoftwareVersion':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'integer', 
                    'multipleOf':1},
                'BasicInformation.Attributes.ManufacturingDate':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'integer', 
                    'multipleOf':1},
                'BasicInformation.Attributes.Reachable':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'boolean'},
                

                'PowerSource.Attributes.Status':{
                    'enabled':False,
                    'title':'Power status',
                    'enabled':False,
                    'readOnly':True, 
                    'type':'boolean'},
                    

                'ThreadNetworkDiagnostics.Attributes.RoutingRole':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},

                'GeneralDiagnostics.Attributes.BootReason':{
                    'enabled':False,
                    'readOnly':True, 
                    'type':'string'},

                'OnOff.Attributes.OnOff':{
                    'title':'State',
                    'readOnly': False,
                    'type':'boolean',
                    '@type':'OnOffProperty',
                    'dev@type':'OnOffSwitch'}, # state

                'BooleanState.Attributes.StateValue':{
                    'title':'State',
                    'readOnly': True,
                    'type':'boolean',
                    '@type':'BooleanProperty',
                    'dev@type':'BinarySensor'}, # readOnly state

                
                'Switch.Attributes.CurrentPosition':{
                    'readOnly': True,
                    'type':'integer'},

                # This is a virtual attribute that it not in the Matter spec
                'Switch.Attributes.CurrentPositionEvent':{
                    'enabled':False,
                    'readOnly': True,
                    'type':'string'},


                'PowerSource.Attributes.BatPercentRemaining':{
                    'title':'Battery level',
                    'readOnly': True,
                    'percent':True,
                    'unit':'percent',
                    'minimum':0,
                    'maximum':100,
                    'type':'integer'},
                'PowerSource.Attributes.BatReplacementNeeded':{
                    'title':'Replace battery',
                    'readOnly': True,
                    'type':'boolean'},

                'RelativeHumidityMeasurement.Attributes.MeasuredValue':{
                    'title':'Humidity',
                    'readOnly':True,
                    'type':'integer',
                    'percent':True,
                    'minimum':0,
                    'maximum':100,
                    'unit':'percent',
                    'multipleOf':0.1,
                    '@type':'HumidityProperty',
                    'dev@type':'HumiditySensor'}, # humidity
                'TemperatureMeasurement.Attributes.MeasuredValue':{
                    'title':'Temperature',
                    'readOnly': True,
                    'type': 'number',
                    'multipleOf':0.1,
                    '@type': 'TemperatureProperty',
                    'dev@type':'TemperatureSensor'}, # temperature
                'PressureMeasurement.Attributes.MeasuredValue':{
                    'title':'Pressure',
                    'readOnly': True,
                    'type': 'number',
                    'multipleOf':0.1,
                    '@type': 'BarometricPressureProperty',
                    'dev@type': 'BarometricPressureSensor'}, # pressure
                'FlowMeasurement.Attributes.MeasuredValue':{
                    'readOnly':True,
                    'type':'number',
                    'multipleOf':0.1,
                    '@type':'LevelProperty',
                    'dev@type':'MultiLevelSensor'}, # flow
                'IlluminanceMeasurement.Attributes.MeasuredValue':{
                    'readOnly':True,
                    'type':'integer',
                    'multipleOf':1,
                    '@type':'LevelProperty',
                    'dev@type':'MultiLevelSensor'}, # illuminance

                'LevelControl.Attributes.CurrentLevel':{ # Could be for a light, but also for audio
                    'readOnly': False,
                    'type':'integer',
                    'percent':True,
                    'minimum':0,
                    'maximum':100,
                    'unit':'percent',
                    'multipleOf':0.1},


                'ColorControl.Attributes.EnhancedColorMode':{
                    'title':'Color mode',
                    'readOnly': True,
                    'type':'string'},

                'ColorControl.Attributes.CurrentHue':{
                    'title':'Color',
                    'readOnly': False,
                    'type':'string',
                    '@type':'ColorProperty',
                    'dev@type':'ColorControl'}, # light color

                #'ColorControl.Attributes.ColorMode':{
                #    'readOnly': False,
                #    'type':'string'}, # light color
                #'ColorControl.Attributes.CurrentX':{
                #    'title':'Color position',
                #    'readOnly': False}, # color X coordinate. Y value will be loaded too if this one is an attribute
                'ColorControl.Attributes.ColorTemperatureMireds':{
                    'title':'Color temperature',
                    'readOnly': False,
                    'type':'integer',
                    #'minimum':3000,
                    #'maximum':7000}, # Color temperature (in Mireds)
                
                # TODO: with color, the properties are all options for the 'light' capability. Done, removed dev@type
                # TODO: color temperature has minimum and maximum values (should use those), and both physical and 'level' (which to choose?). Done, should be overridden later
                # https://github.com/project-chip/connectedhomeip/blob/f24ce30a0e120e7bb8649c0ed2fa4558a03b28a5/examples/all-clusters-app/ameba/main/include/ColorControlCommands.h#L302

  


                #'OccupancySensing.Attributes.Occupancy':{
                #    'readOnly': True,
                #    'type':'boolean',
                #    '@type': 'MotionProperty',
                #    'dev@type':'MotionSensor'}, # occupancy
                'OccupancySensing.Attributes.Occupancy':{
                    'title':'Occupancy',
                    'readOnly': True,
                    'type': 'boolean',
                    '@type': 'OccupiedProperty',
                    'dev@type':'OccupancySensor'},

                'OccupancySensing.Attributes.OccupancySensorTypeEnum':{
                    'title':'Sensor type',
                    'readOnly': True,
                    'type':'string'},
                    #'enum':['PIR','Ultrasonic','PIRAndUltrasonic','PhysicalContact']},

                'OccupancySensing.Attributes.PIROccupiedToUnoccupiedDelay':{
                    'title':'Delay',
                    'readOnly': True,
                    'type':'integer',
                    'unit':'s'},


                'AirQuality.Attributes.AirQuality':{
                    'readOnly': True,
                    'type':'string'
                    },

                'SmokeCOAlarm.Attributes.AlarmStateEnum':{
                    'readOnly': True,
                    'type':'string'
                    },
                    #'enum':['Normal','Warning','Critical']},
                'SmokeCOAlarm.Attributes.SensitivityEnum':{
                    'title':'Sensitivity',
                    'readOnly': True,
                    'type':'string'
                    },
                    #'enum':['High','Standard','Low']},

                #'SmokeCOAlarm.Attributes.FeatureMap':{
                #    'title':'Type',
                #    'readOnly': True,
                #    'type':'string',
                #    'enum':['SmokeAlarm','COAlarm']},
                'SmokeCOAlarm.Attributes.ExpressedStateEnum':{
                    'title':'Status',
                    'readOnly':True,
                    'type':'string'
                    },

                   # 'enum':['Normal','SmokeAlarm','COAlarm','BatteryAlert','Testing','HardwareFault','EndOfService','InterconnectSmoke','InterconnectCO']},
                'SmokeCOAlarm.Attributes.ContaminationStateEnum':{
                    'title':'Contamination state',
                    'readOnly': True,
                    'type':'string'},
                    #'enum':['Normal','Low','Warning','Critical']
                    },

                'Pm1ConcentrationMeasurement.Attributes.MeasuredValue':{
                    'title':'Very fine dust concentration',
                    'readOnly': True,
                    'type': 'number',
                    },
                'Pm1ConcentrationMeasurement.Attributes.LevelValue':{
                    'title':'Very fine dust opinion',
                    'readOnly': True,
                    'type': 'string',
                    'enum': ['Unknown','Low','Medium','High','Critical']
                    },
                'Pm25ConcentrationMeasurement.Attributes.MeasuredValue':{
                    'title':'Fine dust concentration',
                    'readOnly': True,
                    'type': 'number',
                    'multipleOf':0.1
                    },
                'Pm25ConcentrationMeasurement.Attributes.LevelValue':{
                    'title':'Fine dust opinion',
                    'readOnly': True,
                    'type': 'string',
                    'enum': ['Unknown','Low','Medium','High','Critical'],
                    '@type': 'DensityProperty',
                    'dev@type':'AirQualitySensor'
                    },
                'Pm10ConcentrationMeasurement.Attributes.MeasuredValue':{
                    'title':'Dust concentration',
                    'readOnly': True,
                    'type': 'number'
                    },
                 'Pm10ConcentrationMeasurement.Attributes.LevelValue':{
                    'title':'Dust opinion',
                    'readOnly': True,
                    'type': 'string',
                    'enum': ['Unknown','Low','Medium','High','Critical']
                    },


                'CarbonDioxideConcentrationMeasurement.Attributes.MeasuredValue':{
                    'title':'Carbon dioxide concentration',
                    'readOnly': True,
                    'type': 'integer',
                    'multipleOf':1,
                    'unit': 'PPM',
                    '@type': 'ConcentrationProperty',
                    'dev@type':'AirQualitySensor'
                    },
                'CarbonDioxideConcentrationMeasurement.Attributes.LevelValue':{
                    'title':'Carbon dioxide opinion',
                    'readOnly': True,
                    'type': 'string',
                    'enum':['Unknown','Low','Medium','High','Critical'],
                    },

                'OzoneConcentrationMeasurement':{
                    'title':'Ozone concentration',
                    'readOnly': True,
                    'type': 'integer',
                    'multipleOf':1,
                    'unit': 'PPM',
                    '@type': 'ConcentrationProperty',
                    'dev@type':'AirQualitySensor'
                    },

                'FormaldehydeConcentrationMeasurement':{
                    'title':'Formaldehyde concentration',
                    'readOnly': True,
                    'type': 'integer',
                    'multipleOf':1,
                    'unit': 'PPM',
                    '@type': 'ConcentrationProperty',
                    'dev@type':'AirQualitySensor'
                    },
                
                'TotalVolatileOrganicCompoundsConcentrationMeasurement':{
                    'title':'VOC concentration',
                    'readOnly': True,
                    'type': 'integer',
                    'multipleOf':1,
                    'unit': 'PPM',
                    '@type': 'ConcentrationProperty',
                    'dev@type':'AirQualitySensor'
                    },
                

                
                # Energy use
                'ElectricalPowerMeasurement.Attributes.Voltage':{
                    'readOnly': True,
                    'type': 'number',
                    '@type': 'VoltageProperty'},
                'ElectricalPowerMeasurement.Attributes.Frequency':{
                    'readOnly': True,
                    'type': 'number',
                    '@type': 'FrequencyProperty'},
                'ElectricalPowerMeasurement.Attributes.ApparentCurrent':{
                    'readOnly': True,
                    'type': 'number'},
                'ElectricalPowerMeasurement.Attributes.ActiveCurrent':{
                    'title':'Current',
                    'readOnly': True,
                    'type': 'number',
                    '@type': 'CurrentProperty'},
                'ElectricalPowerMeasurement.Attributes.ApparentPower':{
                    'readOnly': True,
                    'type': 'number'},
                'ElectricalPowerMeasurement.Attributes.ActivePower':{ # You typically pay for active power, which is the actual power consumed by your electrical devices 
                    'title':'Power',
                    'readOnly': True,
                    'type': 'number',
                    '@type': 'InstantaneousPowerProperty',
                    'dev@type':'EnergyMonitor'},
                'ElectricalPowerMeasurement.Attributes.PowerFactor':{
                    'readOnly': True,
                    'type': 'number',
                    '@type': 'InstantaneousPowerFactorProperty'},



                # PUMP
                'PumpConfigurationandControl.atttributes.ControlModeEnum':{
                    'readOnly': False,
                    'type': 'string'},


                # PumpStatusBitmap

                # Dishwasher Mode

           }




            supported_types = list(supported_attributes.keys())
            if self.DEBUG:
                print("all supported_types: " + str(supported_types))



            # Keep track of capabilities and titles we've used
            used_property_titles = [] # keep track of which property titles have been used already in this device, to avoid doubles.
            used_property_at_types = [] # keep track of which property @types have already been added to the device. Only one per type is allowed.

            # Check if it's useful to add DataMute property. If there is a readOnly property, then it is useful.
            add_data_mute = False

            # Check if it's useful to add DataBlur property. If there is a readOnly property that is a number (and it's not battery percentage), then it is useful.
            add_data_blur = False



            #
            # PREPARATION LOOP
            #
            # As preparation, loop over the node and make a simple list of all shortened attributes
            if self.DEBUG:
                print("\n\n\n")
            all_short_attributes = {}

            

            #if 'attributes' in node:
            if 'attributes_list' in node:

                if not 'nodez' in self.adapter.persistent_data:
                    self.adapter.persistent_data['nodez'] = {}

                if not device_id in self.adapter.persistent_data['nodez']:
                    self.adapter.persistent_data['nodez'][device_id] = {}

                if not 'attributes' in self.adapter.persistent_data['nodez'][device_id]:
                    self.adapter.persistent_data['nodez'][device_id]['attributes'] = {}




                for endpoint_name in list(node['attributes_list'].keys()):
                    if self.DEBUG:
                        print("Device: preparation loop: checking endpoint_name: ", endpoint_name)


                    if not endpoint_name in self.adapter.persistent_data['nodez'][device_id]['attributes']:
                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name] = {}

                    


                    #
                    #  PRE-PRE-CHECK - add virtual event attribute
                    #

                    attribute_code_list = list(node['attributes_list'][endpoint_name].keys())

                    # I'm not sure this is of any use
                    for persistent_attribute_code in list(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name].keys()):
                        if persistent_attribute_code not in attribute_code_list:
                            if self.DEBUG:
                                print("Adding a (likely virtual) attribute code to the attribute_code_list for this endpoint: ", endpoint_name, persistent_attribute_code)
                            attribute_code_list.append(persistent_attribute_code)
                            

                    
                    
                    
                    # figure out available clusters within this endpoint
                    available_clusters = []
                    for attribute_code in attribute_code_list:
                        if '.Attributes.' in str(attribute_code):
                            cluster_name = str(attribute_code.split('.Attributes.')[0])

                            if not cluster_name in available_clusters:
                                available_clusters.append(cluster_name)
                                if cluster_name in self.adapter.events_lookup:
                                    if self.DEBUG:
                                        print("this cluster has events: ", cluster_name)
                                    if self.adapter.create_extra_properties == True:
                                        attribute_code_list.append(str(cluster_name) + '.Attributes.RecentEvent')
                                else:
                                    if self.DEBUG:
                                        print("this cluster does not have events: ", cluster_name)

                    if self.DEBUG:
                        print("\nDevice: pre-check: attribute_code_list: \n", json.dumps(attribute_code_list,indent=2),"\n\n") # sort_keys=True,
                    
                    # TODO: at this point it could be that there are even more attribute codes in persistent data which this list does not contain

                    # this is only for this endpoint
                    for attribute_code in attribute_code_list:

                        try:

                            early_value = None
                            cluster_name = str(attribute_code.split('.Attributes.')[0])

                            if str(cluster_name).isdigit():
                                if self.DEBUG:
                                    print("skipping cluster_name that is a number: ", cluster_name)
                                continue

                            if cluster_name in clusters_to_ignore:
                                if self.DEBUG:
                                    print("skipping cluster: ", cluster_name)
                                continue
                            else:
                                if self.DEBUG:
                                    print("\nattribute_code: ", attribute_code)

                            if not '.Attributes.' in str(attribute_code):
                                if self.DEBUG:
                                    print("\nERROR, no '.Attributes.' in attribute_code? ", attribute_code)
                                continue

                            attribute_name = str(attribute_code.split('.Attributes.')[1])
                            enum_attribute_name = attribute_name
                            if not enum_attribute_name.endswith('Enum'):
                                enum_attribute_name = enum_attribute_name + 'Enum'

                            if attribute_name == 'FeatureMap':
                                # TODO: handle FeatureMap better, as it contains very useful information
                                if self.DEBUG:
                                    print("skipping FeatureMap")
                                continue

                            if cluster_name == 'TimeSynchronization' and not str(self.id) in self.adapter.matter_devices_with_time_sync:
                                self.timesync_endpoint_id = int(endpoint_name.replace('Endpoint',''))
                                self.adapter.matter_devices_with_time_sync.append(str(self.id))
                                if self.DEBUG:
                                    print("list of devices with timeSynchronization is now: ", self.adapter.matter_devices_with_time_sync)

                                if str(self.id) in self.adapter.reconnected_devices:
                                    if self.DEBUG:
                                        print("This device seems to already be connected, so not doing time sync immediately")
                                    self.sync_time()
                                else:
                                    if self.DEBUG:
                                        print("WARNING, not initiating timesync during Thing creation, as the device doesn't seem to actually be reconnected yet")




                            #if not endpoint_name in self.adapter.persistent_data['nodez'][device_id]['attributes']:
                            #    if self.DEBUG:
                            #        print("adding missing endpoint to persistent data")
                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name] = {}

                            #if 'Candle.' in attribute_code:

                            # Candle can never be in the attribute code at this point, since the attribute_codes_list is only generated from the actual matter attributes, and no virtual candle ones
                            #if ('Candle.' in attribute_code and self.adapter.add_hacky_properties) or (attribute_code in node['attributes_list'][endpoint_name] and isinstance(node['attributes_list'][endpoint_name][attribute_code],(str,int,float,bool)) ):
                            if 'Candle.' in attribute_code or (attribute_code.endswith('.RecentEvent') and self.adapter.create_extra_properties == True) or (attribute_code in node['attributes_list'][endpoint_name] and isinstance(node['attributes_list'][endpoint_name][attribute_code],(str,int,float,bool)) ):

                                if not attribute_code in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]:
                                    if self.DEBUG:
                                        print("adding attribute_code to persistent_data:  device_id, attribute_code: ", device_id, attribute_code)
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code] = {}
                                    self.adapter.should_save = True

                                if attribute_code in node['attributes_list'][endpoint_name]:
                                    if self.DEBUG:
                                        print("  this attribute seems to have a useable simple value: ", node['attributes_list'][endpoint_name][attribute_code])
                                    early_value = node['attributes_list'][endpoint_name][attribute_code]

                                    if isinstance(early_value,(int,float)):
                                        if self.DEBUG:
                                            print("Device: early_value BEFORE calling divide_incoming_value_by_multiplier:", early_value)
                                        early_value = self.adapter.divide_incoming_value_by_multiplier(early_value, cluster_name, attribute_name)
                                        if self.DEBUG:
                                            print("Device: early_value _AFTER calling divide_incoming_value_by_multiplier:", early_value)

                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['value'] = early_value
                                    #if self.DEBUG:
                                    #    print("early value set to persistent data")

                                # Set an initial value for virtual 'hacky' attributes
                                elif 'Candle.' in attribute_code:
                                    if self.DEBUG:
                                        print("Device: pre-check: spotted attribute_code with Candle in it: ", attribute_code)
                                    if 'value' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['value'] = None
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['supported'] = True
                                    if 'enabled' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True

                                #Set an intial value for virtual 'event' attribute
                                elif attribute_code.endswith('.Attributes.RecentEvent') and self.adapter.create_extra_properties == True:
                                    if self.DEBUG:
                                        print("Device: pre-check: spotted RecentEvent attribute, and create_extra_properties is True: ", attribute_code)
                                    if 'value' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['value'] = 'None'
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['supported'] = True
                                    if 'enabled' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True
                                else:
                                    if self.DEBUG:
                                        print("warning: attribute_code fell through: no early value is being set for: ", attribute_code)

                                if attribute_code in supported_types:
                                    #if self.DEBUG:
                                    #    print("  first_loop: nice, this attribute is in supported_types")
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['supported'] = True
                                else:
                                    if self.DEBUG:
                                        print("first_loop: this attribute is NOT in supported_types")

                                if 'enabled' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                    if self.DEBUG:
                                        print("Device: early pre-check:  setting attribute's initial enabled state")
                                    if attribute_code.endswith('.Attributes.RecentEvent') and self.adapter.create_extra_properties == True:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True
                                    elif attribute_code in supported_types:
                                        if 'enabled' in supported_attributes[attribute_code] and isinstance(supported_attributes[attribute_code]['enabled'],bool):
                                            if self.DEBUG:
                                                print("Device: early pre-check: setting enabled state of attribute to the default value provided in supported_types: ", attribute_code, supported_attributes[attribute_code]['enabled'])
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = bool(supported_attributes[attribute_code]['enabled'])
                                        else:
                                            if self.DEBUG:
                                                print("Device: early pre-check: setting enabled state of attribute to True because it was in supported_attributes: ", attribute_code)
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True
                                    else:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = False
                                    self.adapter.should_save = True
                                else:
                                    if self.DEBUG:
                                        print("Device: early pre-check: this attribute_code already has an enabled state: ", attribute_code, self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'])

                                # Override enabled state based on user preference
                                if 'customizations' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                    if 'enabled' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['customizations']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = bool(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['customizations']['enabled'])
                                        if self.DEBUG:
                                            print("device: early pre-check loop: user has overridden the enabled state of this attribute: ", attribute_code)



                                # GET VENDOR NAME, PRODUCT NAME, AND UNIQUE ID

                                """
                                "vendor_name" "0/40/1"
                                "product_name" "0/40/3"
                                "node_label" "0/40/5"
                                "serial_number" "0/40/15"
                                """

                                try:
                                    # Save vendor name in nodez dict
                                    if attribute_code in node['attributes_list'][endpoint_name]:
                                        if attribute_code == 'BasicInformation.Attributes.VendorName' and isinstance(node['attributes_list'][endpoint_name][attribute_code],str):
                                            if not 'vendor_name' in self.adapter.persistent_data['nodez'][device_id]:
                                                self.adapter.should_save = True

                                            self.adapter.persistent_data['nodez'][device_id]['vendor_name'] = str(node['attributes_list'][endpoint_name][attribute_code])
                                            if self.DEBUG:
                                                print("  vendor_name: " + str(self.adapter.persistent_data['nodez'][device_id]['vendor_name']))


                                        # Save product name in nodez dict
                                        elif attribute_code == 'BasicInformation.Attributes.ProductName' and isinstance(node['attributes_list'][endpoint_name][attribute_code],str):
                                            if not 'product_name' in self.adapter.persistent_data['nodez'][device_id]:
                                                self.adapter.should_save = True
                                            self.adapter.persistent_data['nodez'][device_id]['product_name'] = str(node['attributes_list'][endpoint_name][attribute_code])
                                            if self.DEBUG:
                                                print("  product_name: " + str(self.adapter.persistent_data['nodez'][device_id]['product_name']))
                                            
                                            # IKEA BILRESA SCROLL WHEEL - create extra virtual properties
                                            if str(self.adapter.persistent_data['nodez'][device_id]['product_name']) == 'BILRESA scroll wheel':
                                                if self.DEBUG:
                                                    print("Spotted a BILRESA scrollwheel. This has some custom code to handle it's non-standard behaviour.")

                                               
                                                if 'BasicInformation.Attributes.ThirdEvent' in self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']:
                                                    if self.DEBUG:
                                                        print("bilresa: BasicInformation.Attributes.ThirdEvent was already in persistent data")
                                                else:
                                                    if self.DEBUG:
                                                        print("bilresa: BasicInformation.Attributes.ThirdEvent was NOT in persistent data yet")

                                                    fancy_indexes = ['First','Second','Third']
                                                    for i in range(3):
                                                        if self.DEBUG:
                                                            print("bilresa ->  i = " + str(i))

                                                        bilresa_state_attribute_name = str(fancy_indexes[i]) + "State"
                                                        bilresa_level_attribute_name = str(fancy_indexes[i]) + "Level"
                                                        bilresa_event_attribute_name = str(fancy_indexes[i]) + "Event"

                                                        if self.DEBUG:
                                                            print("device: bilresa_state_attribute_name: ", bilresa_state_attribute_name)
                                                            print("device: bilresa_level_attribute_name: ", bilresa_level_attribute_name)
                                                            print("device: bilresa_event_attribute_name: ", bilresa_event_attribute_name)

                                                        # TODO: maybe it's a bad idea to add these to the BasicInformation cluster?

                                                        self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_state_attribute_name] = {"supported":True, "enabled":True, "value":False, "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_state_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_state_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_state_attribute_name,
                                                                            "description": {
                                                                                #"title": "Scroll wheel " + str(i + 1) + " state",
                                                                                "title": str(fancy_indexes[i]) + " state",
                                                                                "description": "Ikea Bilresa remote control wheel virtual switch",
                                                                                "type": "boolean",
                                                                                "@type": "OnOffProperty"
                                                                            },
                                                                            "dev@type": ['MultiLevelSwitch'],
                                                                            "endpoint": 0
                                                                        }
                                                                    }
 

                                                        self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_event_attribute_name] = {"supported":True, "enabled":True, "value":"None", "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_event_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_event_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_event_attribute_name,
                                                                            "description": {
                                                                                "title": str(fancy_indexes[i]) + " event",
                                                                                "description": "Ikea Bilresa remote control wheel virtual switch event",
                                                                                "readOnly":True,
                                                                                "type": "string",
                                                                                "enum": ["None","Click","DoubleClick","TripleClick","LongPress"]
                                                                            },
                                                                            "endpoint": 0
                                                                        }
                                                                    }
                                                    
                                                        
                                                        self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_level_attribute_name] = {"supported":True, "enabled":True, "value":0, "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_level_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_level_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_level_attribute_name,
                                                                            "description": {
                                                                                #"title": "Scroll wheel " + str(i + 1),
                                                                                "title": str(fancy_indexes[i]) + " level",
                                                                                "description": "Ikea Bilresa remote control wheel virtual level",
                                                                                "type": "integer",
                                                                                "readOnly": True,
                                                                                "multipleOf": 1,
                                                                                "minimum": 0,
                                                                                "maximum": 100,
                                                                                "unit": "percent",
                                                                                "@type": "LevelProperty"
                                                                            },
                                                                            "dev@type": ['MultiLevelSwitch'],
                                                                            "endpoint": 0
                                                                        }
                                                                    }
                                                        #if i == 0:
                                                            #self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['BasicInformation.Attributes.BilresaState' + str(i)]['property']['description']['@type'] = 'OnOffProperty'
                                                            # self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['BasicInformation.Attributes.BilresaLevel' + str(i)]['property']['description']['@type'] = 'LevelProperty'
                                                            #if 'MultiLevelSwitch' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['BasicInformation.Attributes.' + bilresa_level_attribute_name]['property']['dev@type']:
                                                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['BasicInformation.Attributes.' + bilresa_level_attribute_name]['property']['dev@type'].append('MultiLevelSwitch')
                                                    self.adapter.should_save = True


                                            # BILRESA DUAL BUTTON
                                            elif str(self.adapter.persistent_data['nodez'][device_id]['product_name']) == 'BILRESA dual button':
                                                if self.DEBUG:
                                                    print("Spotted a BILRESA dual button remote. This has some custom code to quickly add a virtual range.")

                                               
                                                if 'BasicInformation.Attributes.FirstEvent' in self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']:
                                                    if self.DEBUG:
                                                        print("bilresa dual button: BasicInformation.Attributes.FirstEvent was already in persistent data")
                                                else:
                                                    if self.DEBUG:
                                                        print("bilresa dual button: BasicInformation.Attributes.FirstEvent was NOT in persistent data yet")

                                                    fancy_indexes = ['First','Second','Third']

                                                    
                                                    for i in range(2):
                                                        if self.DEBUG:
                                                            print("bilresa ->  i = " + str(i))

                                                        bilresa_state_attribute_name = str(fancy_indexes[i]) + "State"
                                                        bilresa_level_attribute_name = str(fancy_indexes[i]) + "Level"
                                                        bilresa_event_attribute_name = str(fancy_indexes[i]) + "Event"

                                                        if self.DEBUG:
                                                            print("device: bilresa_state_attribute_name: ", bilresa_state_attribute_name)
                                                            print("device: bilresa_level_attribute_name: ", bilresa_level_attribute_name)
                                                            print("device: bilresa_event_attribute_name: ", bilresa_event_attribute_name)

                                                        # TODO: maybe it's a bad idea to add these to the BasicInformation cluster?

                                                        self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_state_attribute_name] = {"supported":True, "enabled":True, "value":False, "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_state_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_state_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_state_attribute_name,
                                                                            "description": {
                                                                                #"title": "Scroll wheel " + str(i + 1) + " state",
                                                                                "title": "State",
                                                                                "description": "Ikea Bilresa remote control state",
                                                                                "type": "boolean",
                                                                                "@type": "OnOffProperty"
                                                                            },
                                                                            "dev@type": ['MultiLevelSwitch'],
                                                                            "endpoint": 0
                                                                        }
                                                                    }
 

                                                        self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_event_attribute_name] = {"supported":True, "enabled":True, "value":"None", "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_event_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_event_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_event_attribute_name,
                                                                            "description": {
                                                                                "title": "Event",
                                                                                "description": "Ikea Bilresa remote control event",
                                                                                "readOnly":True,
                                                                                "type": "string",
                                                                                "enum": ["None","Click","DoubleClick","LongPress"]
                                                                            },
                                                                            "endpoint": 0
                                                                        }
                                                                    }
                                                    
                                                        # Only create one percentage level
                                                        if i == 0:
                                                            self.adapter.persistent_data['nodez'][device_id]['attributes']['Endpoint0']['BasicInformation.Attributes.' + bilresa_level_attribute_name] = {"supported":True, "enabled":True, "value":0, "hacky": True, "property": {
                                                                            "attribute_code": "BasicInformation.Attributes." + bilresa_level_attribute_name,
                                                                            "id": "property-Endpoint0-BasicInformation-" + bilresa_level_attribute_name,
                                                                            "cluster_name": "BasicInformation",
                                                                            "attribute_name": bilresa_level_attribute_name,
                                                                            "description": {
                                                                                "title": "Level",
                                                                                "description": "Ikea Bilresa remote control level",
                                                                                "type": "integer",
                                                                                "readOnly": True,
                                                                                "multipleOf": 1,
                                                                                "minimum": 0,
                                                                                "maximum": 100,
                                                                                "unit": "percent",
                                                                                "@type": "LevelProperty"
                                                                            },
                                                                            "dev@type": ['MultiLevelSwitch'],
                                                                            "endpoint": 0
                                                                        }
                                                                    }


                                                    self.adapter.should_save = True
                                                
                                                        


                                        # Save unique ID to nodez dict
                                        elif attribute_code == 'BasicInformation.Attributes.UniqueID' and isinstance(node['attributes_list'][endpoint_name][attribute_code],(str,int,float)):
                                            if not 'unique_id' in self.adapter.persistent_data['nodez'][device_id]:
                                                self.adapter.should_save = True
                                            self.adapter.persistent_data['nodez'][device_id]['unique_id'] = str(node['attributes_list'][endpoint_name][attribute_code])
                                            if self.DEBUG:
                                                print("  unique_id: " + str(self.adapter.persistent_data['nodez'][device_id]['unique_id']))


                                        # Save hardware version to nodez dict
                                        elif attribute_code == 'BasicInformation.Attributes.HardwareVersionString' and isinstance(node['attributes_list'][endpoint_name][attribute_code],str):
                                            if not 'hardware_version' in self.adapter.persistent_data['nodez'][device_id]:
                                                self.adapter.should_save = True
                                            self.adapter.persistent_data['nodez'][device_id]['hardware_version'] = str(node['attributes_list'][endpoint_name][attribute_code])
                                            if self.DEBUG:
                                                print("  hardware_version: " + str(self.adapter.persistent_data['nodez'][device_id]['hardware_version']))


                                        # Save software version to nodez dict
                                        if attribute_code == 'BasicInformation.Attributes.SoftwareVersionString' and isinstance(node['attributes_list'][endpoint_name][attribute_code],str):
                                            if not 'software_version' in self.adapter.persistent_data['nodez'][device_id]:
                                                self.adapter.should_save = True
                                            elif 'software_version' in self.adapter.persistent_data['nodez'][device_id] and str(self.adapter.persistent_data['nodez'][device_id]['software_version']) != str(node['attributes_list'][endpoint_name][attribute_code]):
                                                if self.DEBUG:
                                                    print("\n\nDEVICE FIRMWARE SOFTWARE VERSION HAS CHANGED!: \n", str(self.adapter.persistent_data['nodez'][device_id]['software_version']), " -> ", str(node['attributes_list'][endpoint_name][attribute_code]), "\n\n")
                                                self.adapter.should_save = True
                                            self.adapter.persistent_data['nodez'][device_id]['software_version'] = str(node['attributes_list'][endpoint_name][attribute_code])
                                            if self.DEBUG:
                                                print("  software_version: " + str(self.adapter.persistent_data['nodez'][device_id]['software_version']))


                                except Exception as ex:
                                    if self.DEBUG:
                                        print("\ncaught error extracting BasicInfo: " + str(ex))
                                        print(traceback.format_exc())

                            # Handle attributes that are lists
                            elif attribute_code in node['attributes_list'][endpoint_name] and isinstance(node['attributes_list'][endpoint_name][attribute_code],list):

                                if attribute_name == 'AcceptedCommandList':
                                    if self.DEBUG:
                                        print("checking out accepted_commands_list (AcceptedCommandList) for attribute_code: ", attribute_code)
                                    if cluster_name in self.adapter.commands_lookup:
                                        if self.DEBUG:
                                            print("ACCEPTED COMMANDS LOOKUP EXISTS FOR cluster_name: ", cluster_name)
                                        if not attribute_code in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]:
                                            if self.DEBUG:
                                                print("adding AcceptedCommandList list to persistent_data:  device_id,attribute_code: ", device_id, attribute_code)
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code] = {'enabled':False}
                                            self.adapter.should_save = True

                                        for command_name in list(self.adapter.commands_lookup[cluster_name].keys()):
                                            #if self.DEBUG:
                                            #    print("checking if command is supported: ", command_name)
                                            if 'id' in self.adapter.commands_lookup[cluster_name][command_name] and self.adapter.commands_lookup[cluster_name][command_name]['id'] in node['attributes_list'][endpoint_name][attribute_code]:
                                                if self.DEBUG:
                                                    print("COMMAND IS ACCEPTED: ", command_name)
                                                if not 'accepted_commands' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['accepted_commands'] = {}
                                                if not command_name in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['accepted_commands']:
                                                    self.adapter.should_save = True
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['accepted_commands'][command_name] = self.adapter.commands_lookup[cluster_name][command_name]

                                                if str(command_name).lower() == 'toggle' and not 'toggle' in self.added_actions:
                                                    self.added_actions.append('toggle')
                                                    action_endpoint_id = int(endpoint_name.replace('Endpoint',''))
                                                    if self.DEBUG:
                                                        print("action_endpoint_id: ", action_endpoint_id)
                                                    self.add_action("Toggle", {"endpoint_id":action_endpoint_id})
                                                    if self.DEBUG:
                                                        print("self.actions: ", self.actions)
                                            else:
                                                if self.DEBUG:
                                                    print("COMMAND IS _NOT_ ACCEPTED: ", command_name)



                                    else:
                                        if self.DEBUG:
                                            print("WARNING, this cluster was not in the commands lookup table: ", cluster_name)

                            else:
                                if self.DEBUG:
                                    print("WARNING, attribute_code fell through during first round: ", attribute_code)


                        except Exception as ex:
                            if self.DEBUG:
                                print("\nERROR: caught error doing first loop over attributes: ", ex)
                                print(traceback.format_exc())


                    


                    #if self.DEBUG:
                    #    print("\n\n\n")
                    #    print("persistent attributes data: ", self.adapter.persistent_data['nodez'][device_id]['attributes'])
                    #    print("\n\n\n")

                
                
                
                
                # Save pairing code if it was provided, as it can now be stored together with the unique_id

                if isinstance(self.my_pairing_code,str) and self.my_pairing_code != "" and \
                  self.my_pairing_code not in self.adapter.persistent_data['pairing_codes'] and \
                  'vendor_name' in self.adapter.persistent_data['nodez'][device_id] and \
                  'product_name' in self.adapter.persistent_data['nodez'][device_id] and \
                  'unique_id' in self.adapter.persistent_data['nodez'][device_id] and \
                  isinstance(self.adapter.persistent_data['nodez'][device_id]['product_name'],str) and \
                  isinstance(self.adapter.persistent_data['nodez'][device_id]['vendor_name'],str) and \
                  len(str(self.adapter.persistent_data['nodez'][device_id]['unique_id'])) > 4:

                    self.adapter.persistent_data['pairing_codes'][str(self.my_pairing_code)] = {
                                'vendor_name': self.adapter.persistent_data['nodez'][device_id]['vendor_name'],
                                'product_name': self.adapter.persistent_data['nodez'][device_id]['product_name'],
                                'unique_id': str(self.adapter.persistent_data['nodez'][device_id]['unique_id']),
                            }
                    self.adapter.should_save = True








                #
                # MAIN ATTRIBUTES LOOP
                #


                for endpoint_name in list(self.adapter.persistent_data['nodez'][device_id]['attributes'].keys()):
                    # Loop over all the node's attributes and only pay attention to the ones that are important
                    if self.DEBUG:
                        print("\n\n------------------------------\nENDPOINT: ", endpoint_name,"\n------------------------------\n\n")
                    for attribute_code in list(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name].keys()):

                        if not attribute_code in self.attribute_code_list:
                            self.attribute_code_list.append(attribute_code)

                        property_value = None

                        try:

                            # If hacky properties are disabled, then stop here
                            #if 'hacky' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code] and self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['hacky'] == True and self.adapter.add_hacky_properties == False:
                            #    if self.DEBUG:
                            #        print("skipping hacky attribute because hacky properties are disabled: ", attribute_code)
                            #    continue

                            # Eh?
                            #if not attribute_code in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]:
                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code] = {}

                            if not 'enabled' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                if self.DEBUG:
                                    print("\nERROR, enabled was missing from persistent data for attribute_code: ", attribute_code)
                                
                                if attribute_code.endswith('.Attributes.RecentEvent') and self.adapter.create_extra_properties == True:
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True
                                    if self.DEBUG:
                                        print("set enabled state of virtual RecentEvent attribute to True")
                                elif attribute_code in supported_types:
                                    if 'enabled' in supported_attributes[attribute_code] and isinstance(supported_attributes[attribute_code]['enabled'],bool):
                                        if self.DEBUG:
                                            print("setting enabled state of attribute to the enabled value in supported_types: ", supported_attributes[attribute_code])
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = bool(supported_attributes[attribute_code]['enabled'])
                                    else:
                                        if self.DEBUG:
                                            print("setting enabled state to True because attribute_code is in supported_types: ", attribute_code, supported_attributes[attribute_code])
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = True
                                else:
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] = False
                                    if self.DEBUG:
                                        print("set initial enabled state of unsupported attribute_code to False: ", attribute_code)

                                self.adapter.should_save = True


                            #
                            #
                            #      S K I P   I F   N O T   E N A B L E D
                            #
                            #


                            # If the attribute is not enabled as a thing property, then stop here
                            if 'enabled' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code] and self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['enabled'] == False:
                                if self.DEBUG:
                                    print("skipping attribute that is not enabled.  attribute_code: ", attribute_code)
                                continue

                            if not '.Attributes.' in str(attribute_code):
                                if self.DEBUG:
                                    print("\n\nERROR, no .Attributes. in attribute_code?: ", attribute_code)
                                continue


                            if self.DEBUG:
                                print("\n\n+\nattribute_code again: ", attribute_code)


                            cluster_name = str(attribute_code.split('.Attributes.')[0])
                            attribute_name = str(attribute_code.split('.Attributes.')[1])
                            enum_attribute_name = attribute_name
                            if not enum_attribute_name.endswith('Enum'):
                                enum_attribute_name = enum_attribute_name + 'Enum'

                            property_id = 'property-' + endpoint_name + '-' + cluster_name + '-' + attribute_name

                            if self.DEBUG:
                                print("- cluster_name: ", cluster_name)
                                print("- attribute_name: ", attribute_name)
                                print("- property_id: ", property_id)





                            #
                            #  HELPER FUNCION TO QUICKLY CHECK IF THE DEVICE HAS A SPECIFIC ATTRIBUTE CODE
                            #
                            
                            def has_attribute_code(test_attribute_code):
                                for test_endpoint_name in list(self.adapter.persistent_data['nodez'][device_id]['attributes'].keys()):
                                    if test_attribute_code in self.adapter.persistent_data['nodez'][device_id]['attributes'][test_endpoint_name]:
                                        return True
                                return False


                            

                            """
                            This attribute SHALL be set such that the following relationship exists:
                            ColorTempPhysicalMinMireds <= CoupleColorTempToLevelMinMireds <= ColorTemperatureMireds
                            Note that since this attribute is stored as a micro reciprocal degree (mired) value (i.e. color temperature
                            in kelvins = 1,000,000 / CoupleColorTempToLevelMinMireds), the CoupleColorTempToLevelMinMireds
                            attribute corresponds to an upper bound on the value of the color temperature
                            Page 264 Copyright © Connectivity Standards Alliance, Inc. All rights reserved.
                            Matter Application Cluster Specification Connectivity Standards Alliance Document 23-27350 July 16, 2025
                            in kelvins supported by the device.
                            """





                            #
                            #
                            #  GET INTIIAL VALUE
                            #
                            #
                            try:
                                if attribute_code in node['attributes_list'][endpoint_name]:

                                    # TODO: technically the value has already been placed in the persistent data in the first loop over all the attributes
                                    # and with the hacky properties, this is even more relevant, since those ONLY have a value in persistent data, and never in node data

                                    if isinstance(node['attributes_list'][endpoint_name][attribute_code],(str,int,float,bool)):
                                        property_value = node['attributes_list'][endpoint_name][attribute_code]
                                        if self.DEBUG:
                                            print("Device: get initial value: raw received value BEFORE divide_incoming_value_by_multiplier: ", property_value)
                                        property_value = self.adapter.divide_incoming_value_by_multiplier(property_value, cluster_name, attribute_name)
                                        if self.DEBUG:
                                            print("Device: get initial value: raw received value _AFTER divide_incoming_value_by_multiplier: ", property_value)

                                    else:
                                        if self.DEBUG:
                                            print("Value fell through (probably an array).  node['attributes_list'][attribute_code]: ", node['attributes_list'][endpoint_name][attribute_code])

                                # Could be a value from a hacky attribute, which would not exist in the node dict
                                elif 'value' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                    property_value = self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['value']
                                else:
                                    if self.DEBUG:
                                        print("getting value fell through")


                                if self.DEBUG:
                                    print("- early value: ", property_value)

                                #if value != None:
                                #self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['value'] = value



                            except Exception as ex:
                                if self.DEBUG:
                                    print("\nERROR: device: caught error extracting initial value: " + str(ex))
                                    print(traceback.format_exc())


                            # GENERATE TITLE

                            try:
                                property_title = '' + attribute_name
                                property_title.replace('OnOff','State')
                                if property_title.startswith('Current') and not property_title.endswith('Current'):
                                    property_title.replace('Current','')

                                #elif attribute_name == 'CurrentPosition' and attribute_code.startswith('Switch'):
                                #    property_title = 'State'

                                if '.Attributes.' in property_title:
                                    property_title = str(property_title.split('.Attributes.')[1])
                                #property_title = uncamel(property_title).replace('_',' ')
                                property_title = uncamel(property_title)

                                if property_title.startswith('bat_'):
                                    property_title = property_title.replace('bat_','battery_')
                                property_title = property_title.replace("_string","")
                                property_title = property_title.replace("_enum","")
                                property_title = property_title.capitalize()
                                property_title = property_title.replace('_',' ')
                                if self.DEBUG:
                                    print("raw property_title: " + str(property_title))

                                # Override title if there is one defined in supported_attributes
                                if attribute_code in supported_attributes and 'title' in supported_attributes[attribute_code].keys():
                                    property_title = str(supported_attributes[attribute_code]['title'])

                                # Use the cluster name as the title basis
                                elif attribute_name == 'MeasuredValue' or attribute_name == 'MeasuredValueEvent':
                                    property_title = cluster_name.replace('Measurement','')
                                    property_title = uncamel(property_title).replace('_',' ')


                                if self.DEBUG:
                                    print("nicer property_title: " + str(property_title))

                                # Make sure the property title is unique
                                try:
                                    if not property_title in used_property_titles:
                                        used_property_titles.append(property_title)
                                    else:
                                        if self.DEBUG:
                                            print("warning, property title was already used: ", property_title)

                                        title_with_endpoint_number = property_title + ' ' + str(endpoint_name).replace('Endpoint','')
                                        if not title_with_endpoint_number in used_property_titles:
                                            property_title = title_with_endpoint_number
                                            used_property_titles.append(title_with_endpoint_number)
                                        else:
                                            keep_looping = True
                                            index = 1
                                            while keep_looping:
                                                index += 1
                                                possible_title = property_title + " " + str(index)
                                                if not possible_title in used_property_titles:
                                                    property_title = possible_title
                                                    used_property_titles.append(possible_title)
                                                    keep_looping = False
                                                    break

                                    if self.DEBUG:
                                        print("Final property title: " + str(property_title))



                                except Exception as ex:
                                    if self.DEBUG:
                                        print("ERROR: device: caught error finding a good property title: " + str(ex))
                                        print(traceback.format_exc())

                                if self.DEBUG:
                                    print("- Final property title: ", attribute_name, " -> ", property_title)

                            except Exception as ex:
                                if self.DEBUG:
                                    print("\nERROR: device: caught error wrangling title: " + str(ex))
                                    print(traceback.format_exc())


                            try:

                                #
                                #   PROPERTY DICT IS NOW ENSURED
                                #

                                if not 'property' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]:
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property'] = {'attribute_code':attribute_code, 'id':property_id, 'cluster_name':cluster_name, 'attribute_name':attribute_name}
                                    self.adapter.should_save = True

                                if not 'description' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']:
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] = {}
                                    self.adapter.should_save = True

                                if not 'dev@type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']:
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'] = []
                                    self.adapter.should_save = True

                                # Add some values that are needed to communicate back to the Matter network in matter_property.py
                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['id'] = property_id
                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['endpoint'] = int(endpoint_name.replace('Endpoint',''))
                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['node_id'] = self.node_id
                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['attribute_code'] = attribute_code



                                if self.DEBUG:
                                    print("ensured property_id: ", property_id)

                            except Exception as ex:
                                if self.DEBUG:
                                    print("device: caught error doing early persistent_data ensuring: " + str(ex))
                                    print(traceback.format_exc())










                            #
                            #
                            #  CREATING / UPDATING PROPERTY DESCRIPTION
                            #
                            #



                            # WEBTHINGS PROPERTY DESCRIPTION AND @-TYPES
                            try:

                                # Basic property description from supported_attributes


                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['title'] = str(property_title)
                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['description'] = 'A Matter device'
                                if attribute_code in supported_attributes:
                                    
                                    if 'type' in supported_attributes[attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = supported_attributes[attribute_code]['type']
                                    if 'readOnly' in supported_attributes[attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['readOnly'] = supported_attributes[attribute_code]['readOnly']

                                    # Percentage shortcut, can be overwritten later on
                                    if 'percent' in attribute_code.lower() or ('percent' in supported_attributes[attribute_code] and supported_attributes[attribute_code]['percent'] == True): # This is always True the case if the attribute exists...
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['multipleOf'] = 1
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = 0
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = 100
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['unit'] = 'percent'

                                    # MultipleOf
                                    if 'multipleOf' in supported_attributes[attribute_code]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['multipleOf'] = supported_attributes[attribute_code]['multipleOf']

                                    # Minimum and maximum number/integer limits
                                    if 'minimum' in supported_attributes[attribute_code]:
                                        if attribute_name in self.adapter.attribute_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = supported_attributes[attribute_code]['minimum'] / self.adapter.attribute_multipliers[attribute_name]
                                        elif cluster_name in self.adapter.cluster_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = supported_attributes[attribute_code]['minimum'] / self.adapter.cluster_multipliers[cluster_name]
                                        else:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = supported_attributes[attribute_code]['minimum']
                                    if 'maximum' in supported_attributes[attribute_code]:
                                        if attribute_name in self.adapter.attribute_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = supported_attributes[attribute_code]['maximum'] / self.adapter.attribute_multipliers[attribute_name]
                                        elif cluster_name in self.adapter.cluster_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = supported_attributes[attribute_code]['maximum'] / self.adapter.cluster_multipliers[cluster_name]
                                        else:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = supported_attributes[attribute_code]['maximum']


                                elif 'percent' in attribute_code.lower(): # This is always True the case if the attribute exists...
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'number'
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['multipleOf'] = 1
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = 0
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = 100
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['unit'] = 'percent'

                                if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                    if isinstance(property_value,int) or str(property_value).isdigit():
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'number'
                                    elif isinstance(property_value,str):
                                        if property_value == 'On' or property_value == 'Off':
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'boolean'
                                        else:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                    elif isinstance(property_value,bool):
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'boolean'
                                    else:
                                        if self.DEBUG:
                                            print("\nERROR, getting description type from value itself fell through. Will fall back to using 'string'")

                                if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                    if self.DEBUG:
                                        print("\n\n\n\nERROR, 'type' was still missing from property description: ", self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'])
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'

                                # TODO: does the controller automatically add forms?
                                # Should it be added to description in the first place?
                                # There don't seem to be forms in the device.
                                #description["forms"] = [{"href": "properties/" + str(property_id)}]



                                if self.DEBUG:
                                    print("initial description: ", attribute_code, self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'])


                            except Exception as ex:
                                if self.DEBUG:
                                    print("caught error creating description for property to place in persistent storage: ", ex)
                                    print(traceback.format_exc())







                            #
                            #
                            #     ADD CAPABILITES
                            #
                            #

                            try:


                                # TODO: analyse featuremap.
                                # 1. turn .FeatureMap into a list of booleans using number_to_boolean_list()
                                # 2. Check that list agains some data source
                                # 3. Use that info to determine optimal capabilities as well as which properties make sense to enable by default

                                # 4. OR use the already implemented AcceptedCommandsList, as that also gives an indication about what the device supports

                                #
                                #
                                #  START WITH ADDING CAPABILITIES FROM supported_attributes
                                #
                                #

                                try:

                                    if attribute_code in supported_attributes:
                                        if self.DEBUG:
                                            print("attribute code is in supported_attributes: ", attribute_code, supported_attributes[attribute_code])
                                        if '@type' in supported_attributes[attribute_code]:
                                            if supported_attributes[attribute_code]['@type'] not in used_property_at_types:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = supported_attributes[attribute_code]['@type']
                                                used_property_at_types.append(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'])
                                            else:
                                                if self.DEBUG:
                                                    print("WARNING, SKIPPING, property capablity was already used in this device: ", supported_attributes[attribute_code]['@type'])

                                        # Theoretically it would be nicer to check if ALL required properies for the dev@type exist. Also, currenty there is a tiny chance that the dev@type is never set
                                        if 'dev@type' in supported_attributes[attribute_code]:
                                            if str(supported_attributes[attribute_code]['dev@type']) not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append( supported_attributes[attribute_code]['dev@type'] )

                                            #if not supported_attributes[attribute_code]['dev@type'] in self._type:
                                            #    #self._type.append( supported_attributes[attribute_code]['dev@type'] )
                                            #    if self.DEBUG:
                                            #        print("add new capability: " + str(supported_attributes[attribute_code]['dev@type']))
                                            #else:
                                            #    if self.DEBUG:
                                            #        print("capability already existed: " + str(supported_attributes[attribute_code]['dev@type']))


                                    elif 'percent' in attribute_code.lower() and attribute_code != 'BatPercentRemaining' and not '@type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'LevelProperty'

                                        # TODO:
                                        # It would be useful to then also add either 'MultiLevelSensor' or 'MultiLevelSwitch' to the dev@type. But for that we need to know if this is a read-only or read-write cluster/attribute

                                        #if not supported_attributes[attribute_code]['dev@type'] in self._type:

                                except Exception as ex:
                                    if self.DEBUG:
                                        print("Device: caught error adding capabilties from supported_attributes: " + str(ex))
                                        print(traceback.format_exc())












                                if not 'description' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']:
                                    if self.DEBUG:
                                        print("ERROR, somehow still missing description in property in persistent data. Aborting.")
                                    break


                                if attribute_code.endswith('.RecentEvent'):
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['readOnly'] = True

                                elif attribute_code == 'OnOff.Attributes.OnOff':
                                    if 'OnOffSwitch' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('OnOffSwitch')
                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'OnOffProperty'

                                # TODO: maybe hide these hacky properties behind an addon setting?
                                elif attribute_code == 'Switch.Attributes.CurrentPosition' and 'Switch.Attributes.NumberOfPositions' in node['attributes_list'][endpoint_name]:
                                    if node['attributes_list'][endpoint_name]['Switch.Attributes.NumberOfPositions'] == 2:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'OnOffProperty'
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'boolean'
                                        if 'OnOffSwitch' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('OnOffSwitch')

                                            #self._type.append("OnOffSwitch")
                                        # TODO: how to handle switches with multiple positions? if it's a read-write cluster, create actions for each one to toggle them?
                                        # TODO: or integrate with a potential variables/ranges/sliders addon, and immediately set one up?
                                    else:
                                        if not 'LevelControl.Attributes.CurrentLevel' in node['attributes_list'][endpoint_name]:
                                            if 'MultiLevelSwitch' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('MultiLevelSwitch')
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'integer'
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = 0
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = int(node['attributes_list'][endpoint_name]['Switch.Attributes.NumberOfPositions'])
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'LevelProperty'


                                # LEVELCONTROL
                                # Is it a light or something like an an audio device?
                                if attribute_code.endswith('.CurrentLevel'):
                                    if 'ColorControl.Attributes.FeatureMap' in node['attributes_list'][endpoint_name]:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['LevelControl.Attributes.CurrentLevel']['property']['description']['@type'] = 'BrightnessProperty'
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['LevelControl.Attributes.CurrentLevel']['property']['description']['title'] = 'Brightness'
                                        if 'Light' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('Light')


                                        # TODO: adjust percentage based on this calculation? Or just not bother?
                                        # Level = MinLevel + (MaxLevel - MinLevel) * (CurrentLevel - 1) / 253.
                                        # ! Value 255 is not used.
                                    else:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['LevelControl.Attributes.CurrentLevel']['property']['description']['@type'] = 'LevelProperty'
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]['LevelControl.Attributes.CurrentLevel']['property']['description']['title'] = 'Level'
                                        if 'MultiLevelSwitch' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('MultiLevelSwitch')


                                # LEVELCONTROL MIN AND MAX LEVEL
                                if attribute_code.endswith('.MinLevel') and isinstance(node['attributes_list'][endpoint_name][attribute_code],(int,float)):

                                    # TODO: there is no multiplier for mired, so this complexity is not needed
                                    if attribute_name in self.adapter.attribute_multipliers:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.attribute_multipliers[attribute_name]
                                    elif cluster_name in self.adapter.cluster_multipliers:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.cluster_multipliers[cluster_name]
                                    else:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code]
                                elif attribute_code.endswith('.MaxLevel') and isinstance(node['attributes_list'][endpoint_name][attribute_code],(int,float)):
                                    if attribute_name in self.adapter.attribute_multipliers:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.attribute_multipliers[attribute_name]
                                    elif cluster_name in self.adapter.cluster_multipliers:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.cluster_multipliers[cluster_name]
                                    else:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code]




                                try:
                                    # COLOR
                                    if attribute_code.startswith('ColorControl'):
                                        if 'Light' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('Light')


                                        # What is determining the color at the moment?
                                        # 0 CurrentHue and CurrentSaturation
                                        # 1 CurrentX and CurrentY
                                        # 2 ColorTemperatureMireds
                                        # 3 EnhancedCurrentHue and CurrentSaturation

                                        if 'ColorControl.Attributes.EnhancedColorMode' in node['attributes_list'][endpoint_name]:
                                            if self.DEBUG:
                                                print("currently determining the color is: ", node['attributes_list'][endpoint_name]['ColorControl.Attributes.EnhancedColorMode'])


                                        # COLOR
                                        try:

                                            # Handled automatically now
                                            #enhanced_color_modes = ['Hue & saturation','X and Y','Color temperature','Enhanced hue & saturation']
                                            #if attribute_code == 'ColorControl.Attributes.EnhancedColorMode':
                                            #    if isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.EnhancedColorMode'],int) and node['attributes_list'][endpoint_name]['ColorControl.Attributes.EnhancedColorMode'] >= 0 and node['attributes_list'][endpoint_name]['ColorControl.Attributes.EnhancedColorMode'] < len(enhanced_color_modes):
                                            #        property_value = enhanced_color_modes[ int(node['attributes_list'][endpoint_name]['ColorControl.Attributes.EnhancedColorMode']) ]
                                            #        if self.DEBUG:
                                            #            print("Color was last set in mode: ", property_value)
                                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['readOnly'] = True
                                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                            #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type']['enum'] = enhanced_color_modes

                                            if self.DEBUG:
                                                print("colorControl: property_value before: ", property_value)
                                            # for the basic non-enhanced hue it seems the value can range between 0 and 254 (int8)
                                            if attribute_code == 'ColorControl.Attributes.CurrentHue': # and not str(property_value).startswith('#')
                                                if 'ColorControl.Attributes.CurrentHue' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name] and \
                                                  'ColorControl.Attributes.CurrentSaturation' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name] and \
                                                  'ColorControl.Attributes.CurrentHue' in node['attributes_list'][endpoint_name] and \
                                                  'ColorControl.Attributes.CurrentSaturation' in node['attributes_list'][endpoint_name] and \
                                                  isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentHue'],(int,float)) and \
                                                  isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentSaturation'],(int,float)):
                                                    # Matter hue and saturation range from 0 to 254, while hsv_to_hex expects values between 0 and 1
                                                    hsv_to_hex_color = hsv_to_hex(node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentHue'] / 254, node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentSaturation'] / 254)
                                                    if self.DEBUG:
                                                        print("HSV to HEX color: ", hsv_to_hex_color)
                                                    if is_hex_color(hsv_to_hex_color):
                                                        if not str(hsv_to_hex_color).startswith('#'):
                                                            hsv_to_hex_color = '#' + hsv_to_hex_color
                                                        property_value = hsv_to_hex_color

                                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'ColorProperty'
                                                        if 'ColorControl' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('ColorControl')


                                            # Turn XY Color in HEX color when parsing the X color, but only if there is a hue attribute

                                            elif attribute_code == 'ColorControl.Attributes.CurrentX': # and not str(property_value).startswith('#')

                                                if 'ColorControl.Attributes.CurrentHue' in node['attributes_list'][endpoint_name]:
                                                    if self.DEBUG:
                                                        print("skipping ColorControl.Attributes.CurrentX because ColorControl.Attributes.CurrentHue exists")

                                                elif 'ColorControl.Attributes.CurrentY' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]:
                                                    # Get Y value too
                                                    color_x_value = node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentX']
                                                    color_y_value = node['attributes_list'][endpoint_name]['ColorControl.Attributes.CurrentY']
                                                    if self.DEBUG:
                                                        print("color x: " + str(color_x_value) + ", y: " + str(color_y_value))

                                                    # value can range between 0 and 65279 (int16)

                                                    # TODO: in one line, theoretically:
                                                    # color_y_value = node['attributes'][ all_short_attributes['ColorControl.Attributes.CurrentY'] ]['value']

                                                    # calculate hex string
                                                    # Matter x and y range from 0 to 65279 (the real value multiplied by 65536), while xy_to_hex expects values between 0 and 1
                                                    property_value = xy_to_hex(color_x_value / 65536, color_y_value / 65536)
                                                    if self.DEBUG:
                                                        print("initial color value from xy_to_hex: ", property_value)
                                                    if isinstance(property_value,str) and not property_value.startswith('#') and len(property_value) == 6:
                                                        property_value = '#' + property_value

                                                    # Only allow it to be the main color capability if there is no CurrentHue attribute
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'ColorProperty'
                                                    if 'ColorControl' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('ColorControl')





                                        except Exception as ex:
                                            if self.DEBUG:
                                                print("Device: caught error optimizing color value: " + str(ex))
                                                print(traceback.format_exc())

                                        # COLOR TEMPERATURE MIN-MAX
                                        # already handled below for color-temperature-only bulbs
                                        #if attribute_code == 'ColorControl.Attributes.ColorTempPhysicalMinMireds' and \
                                        #  isinstance(node['attributes_list'][endpoint_name][attribute_code],(int,float)) and \
                                        #  'ColorControl.Attributes.ColorTempPhysicalMaxMireds' in node['attributes_list'][endpoint_name] and \
                                        #  isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMaxMireds'],(int,float)):
                                        #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code]
                                        #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code]







                                    #if attribute_code == 'ColorControl.Attributes.CurrentHue':
                                    #    if 'ColorControl.Attributes.CurrentSaturation' in node['attributes_list'][endpoint_name]:
                                    #        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'ColorProperty'

                                    # Override minimum and maximum mireds according to provided data
                                    if attribute_code == 'ColorControl.Attributes.ColorTemperatureMireds':
                                        # TODO: does this affect actual color control?
                                        if 'ColorControl.Attributes.ColorTempPhysicalMinMireds' in node['attributes_list'][endpoint_name] and 'ColorControl.Attributes.ColorTempPhysicalMaxMireds' in node['attributes_list'][endpoint_name]:
                                            if isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMinMireds'],int) and isinstance(node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMaxMireds'],int):
                                                if attribute_name in self.adapter.attribute_multipliers:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMinMireds'] / self.adapter.attribute_multipliers[attribute_name]
                                                elif cluster_name in self.adapter.cluster_multipliers:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMinMireds'] / self.adapter.cluster_multipliers[cluster_name]
                                                else:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMinMireds']
                                                
                                                if attribute_name in self.adapter.attribute_multipliers:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMaxMireds'] / self.adapter.attribute_multipliers[attribute_name]
                                                if cluster_name in self.adapter.cluster_multipliers:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMaxMireds'] / self.adapter.cluster_multipliers[cluster_name]
                                                else:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name]['ColorControl.Attributes.ColorTempPhysicalMaxMireds']

                                        # Color temperature only
                                        if not 'ColorControl.Attributes.CurrentHue' in node['attributes_list'][endpoint_name]:
                                            if 'Light' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('Light')
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'ColorTemperatureProperty'


                                except Exception as ex:
                                    if self.DEBUG:
                                        print("Device: caught error adding color capabilties: " + str(ex))
                                        print(traceback.format_exc())





                                # LEAK
                                # Ikea's water leak sensor registers itself as a boolean sensor. It seems the Matter spec (1.4) doesn't have a leak cluster?
                                if attribute_code == 'BooleanState.Attributes.StateValue':
                                    if 'product_name' in self.adapter.persistent_data['nodez'][device_id] and ' leak ' in self.adapter.persistent_data['nodez'][device_id]['product_name']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'] = ['LeakSensor']
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['@type'] = 'LeakProperty'






                                # Smart power plug, or an energy monitor without a switch function
                                if attribute_code == 'ElectricalPowerMeasurement.Attributes.ActivePower':
                                    if 'EnergyMonitor' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('EnergyMonitor')
                                    if has_attribute_code('OnOff.Attributes.OnOff'):
                                        if 'SmartPlug' not in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('SmartPlug')
                                    
                                







                                # MEASUREMENT
                                try:
                                    
                                    # self.adapter.enums_lookup also contains lookup tables for measurement units, so the entire process of adding the correct unit is now automated

                                    if attribute_code.endswith('.MeasurementUnit'):
                                        if cluster_name in self.adapter.enums_lookup and enum_attribute_name in self.adapter.enums_lookup[cluster_name]:
                                            if self.DEBUG:
                                                print("potential measurement units for this cluster: ", cluster_name, self.adapter.enums_lookup[cluster_name][enum_attribute_name])
                                                print("- unit index: ", property_value)
                                            if isinstance(property_value,int) and property_value >= 0 and property_value < len(self.adapter.enums_lookup[cluster_name][enum_attribute_name]):
                                                unit = self.adapter.enums_lookup[cluster_name][enum_attribute_name][property_value]
                                                if self.DEBUG:
                                                    print("CLUSTER_NAME,UNIT: ", cluster_name, unit)
                                                measured_value_attribute_code = str(cluster_name) + '.attributes.MeasuredValue'
                                                if self.DEBUG:
                                                    print("trying to find MeasuredValue:  measured_value_attribute_code: ", measured_value_attribute_code)
                                                if measured_value_attribute_code in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]:
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][measured_value_attribute_code]['property']['description']['unit'] = unit
                                                    if self.DEBUG:
                                                        print("OK, FOUND UNIT! UNIT ADDED:  attribute_code,unit:", measured_value_attribute_code, unit)
                                    else:
                                        if cluster_name in self.adapter.enums_lookup and attribute_name in self.adapter.enums_lookup[cluster_name]:
                                            if self.DEBUG:
                                                print("\nTODO: cluster_name and attribute_name were found in enums_lookup while not being MeasurementUnit.  cluster_name, attribute_name: ", cluster_name, attribute_name)
                                    
                                    
                                    #CarbonDioxideConcentrationMeasurement

                                    #unit_db = {
                                    #        'Tolerance': [None,'mV','mA','mA','mA','Mw','mVAR','mVA','mV','mA','mW','mHz',None,'mA','mWh'],
                                    #        'MeasurementUnit': ['PPM','PPB','PPT','MGM3','UGM3','NGM3','PM3','BQM3']
                                    #    }

                                    
                                        #loop over the properties to find one we can add this unit to.
                                        
                                    # measurement tolerance
                                    #tolerance_types = [None,'mV','mA','mA','mA','Mw','mVAR','mVA','mV','mA','mW','mHz',None,'mA','mWh']
                                    #if attribute_code.endswith('.Tolerance') and isinstance(node['attributes_list'][endpoint_name][attribute_code],(int)) and node['attributes_list'][endpoint_name][attribute_code] > 0 and node['attributes_list'][endpoint_name][attribute_code] < len(tolerance_types):
                                    #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['unit'] = tolerance_types[node['attributes_list'][endpoint_name][attribute_code]]

                                    #elif attribute_code.endswith('.MeasurementUnit'):


                                    if attribute_code.endswith('.MeasuredValue'):
                                        if attribute_code.replace('.MeasuredValue','.MinMeasuredValue') in node['attributes_list'][endpoint_name] and \
                                          isinstance(node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MinMeasuredValue')],(int,float)) and \
                                          attribute_code.replace('.MeasuredValue','.MaxMeasuredValue') in node['attributes_list'][endpoint_name] and \
                                          isinstance(node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MaxMeasuredValue')],(int,float)):
                                            if self.DEBUG:
                                                print("OK, while parsing MeasuredValue attribute the MinMeasuredValue and MaxMeasuredValue were also spotted. Will attempt to apply multiplier (if available) to them too")
                                            if attribute_name in self.adapter.attribute_multipliers:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MinMeasuredValue')] / self.adapter.attribute_multipliers[attribute_name]
                                            elif cluster_name in self.adapter.cluster_multipliers:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MinMeasuredValue')] / self.adapter.cluster_multipliers[cluster_name]
                                            else:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MinMeasuredValue')]
                                            if attribute_name in self.adapter.attribute_multipliers:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MaxMeasuredValue')] / self.adapter.attribute_multipliers[attribute_name]
                                            elif cluster_name in self.adapter.cluster_multipliers:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MaxMeasuredValue')] / self.adapter.cluster_multipliers[cluster_name]
                                            else:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.MeasuredValue','.MaxMeasuredValue')]

                                        # Air quality particle concentration unit
                                        #if 'ConcentrationMeasurement.' in attribute_code:
                                        #    concentration_measurement_units = ['PPM','PPB','PPT','MGM3','UGM3','NGM3','PM3','BQM3']
                                        #    
                                        #        if isinstance(property_value,'int') and property_value >= 0 and property_value < len(concentration_measurement_units):
                                        #            property_value = concentration_measurement_units[property_value]
                                                
                                                

                                    if attribute_name == 'MinMeasuredValue' or attribute_name == 'MaxMeasuredValue':
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['readOnly'] = True



                                    # MEASUREMENT MIN-MAX
                                    if attribute_code.endswith('.RangeMin ') and \
                                      not 'minimum' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] and \
                                      isinstance(node['attributes_list'][endpoint_name][attribute_code],(int,float)) and \
                                      attribute_code.replace('.RangeMin','.RangeMax') in node['attributes_list'][endpoint_name][attribute_code]:
                                        if attribute_name in self.adapter.attribute_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.attribute_multipliers[attribute_name]
                                        elif cluster_name in self.adapter.cluster_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code] / self.adapter.cluster_multipliers[cluster_name]
                                        else:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['minimum'] = node['attributes_list'][endpoint_name][attribute_code]
                                        if attribute_name in self.adapter.attribute_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.RangeMin','.RangeMax')] / self.adapter.attribute_multipliers[attribute_name]
                                        elif cluster_name in self.adapter.cluster_multipliers:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.RangeMin','.RangeMax')] / self.adapter.cluster_multipliers[cluster_name]
                                        else:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['maximum'] = node['attributes_list'][endpoint_name][attribute_code.replace('.RangeMin','.RangeMax')]


                                    #if attribute_code == 'OccupancySensing.Attributes.OccupancySensorTypeEnum' and isinstance(node['attributes_list'][endpoint_name][attribute_code],int):
                                    #    occupancy_sensor_types = ['PIR','Ultrasonic','PIRAndUltrasonic','PhysicalContact']
                                    #    if node['attributes_list'][endpoint_name][attribute_code] >= 0 and node['attributes_list'][endpoint_name][attribute_code] < len(occupancy_sensor_types):
                                    #        property_value = occupancy_sensor_types[node['attributes_list'][endpoint_name][attribute_code]]


                                    # ElectricalEnergyMeasurement is more about high-level electricity flowing in or out (sending solar energy back to the grid, for example)
                                    # ElectricalPowerMeasurement seems more like a simple monitoring device

                                    

                                except Exception as ex:
                                    if self.DEBUG:
                                        print("Device: caught error adding measurement capabilties: " + str(ex))
                                        print(traceback.format_exc())

                                """
                                capability_translations = {
                                    'TemperatureMeasurement':'TemperatureSensor',
                                    'PressureMeasurement':'BarometricPressureSensor',
                                    'RelativeHumidityMeasurement':'HumiditySensor',
                                    'OccupancySensing':'OccupancySensor',
                                    'SmokeCOAlarm':'SmokeSensor',
                                    'ElectricalPowerMeasurement':'EnergyMonitor',
                                }
                                """
                                #if attribute_code.startswith('TemperatureMeasurement.') and not 'TemperatureSensor' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type'].append('TemperatureSensor')










                                # GET ENUM VALUE



                                try:

                                    # GET EVENTS ENUM

                                    if attribute_code.endswith('.RecentEvent') and cluster_name in self.adapter.events_lookup:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = list(self.adapter.events_lookup[cluster_name])
                                        if self.DEBUG:
                                            print("set RecentEvent enum for attribute_code: ", attribute_code, self.adapter.events_lookup[cluster_name])



                                    if str(cluster_name) in self.adapter.enums_lookup and str(attribute_name) in self.adapter.enums_lookup[str(cluster_name)]:
                                        #if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                        #if str(cluster_name).endswith('Enum'):
                                        #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                        #if self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'string':
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = list(self.adapter.enums_lookup[str(cluster_name)][str(attribute_name)])
                                        self.adapter.should_save = True
                                        if isinstance(property_value,int) and property_value >=0 and property_value < len(self.adapter.enums_lookup[str(cluster_name)][str(attribute_name)]):
                                            property_value = str(self.adapter.enums_lookup[str(cluster_name)][str(attribute_name)][property_value])
                                            if self.DEBUG:
                                                print("OK, switched property value from number to string from enums_lookup: ", property_value, self.adapter.enums_lookup[attribute_name])





                                    elif attribute_name in self.adapter.other_lookup:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = list(self.adapter.other_lookup[attribute_name])
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                        if self.DEBUG:
                                            print("WARNING, adding enum to thing property description from OTHER_lookup, for attribute_name: ", attribute_code, attribute_name, self.adapter.other_lookup[attribute_name])




                                    # GET ENUM LIST FROM ENUMS_LOOKUP
                                    """
                                    if attribute_name == 'MeasurementMedium':
                                        if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = ['Air','Water','Soil']
                                            self.adapter.should_save = True
                                            if isinstance(property_value,int) and property_value >=0 and property_value < 3:
                                                property_value = self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'][property_value]
                                                if self.DEBUG:
                                                    print("measurement medium has been set to: ", property_value)

                                    elif attribute_code.endswith('Enum'):
                                        attribute_code_sans_enum = attribute_code.removesuffix('Enum')
                                        if attribute_code_sans_enum in self.adapter.enums_lookup:
                                            if self.DEBUG:
                                                print("adding enum to device.  attribute_code,enum: ", attribute_code, self.adapter.enums_lookup[attribute_code_sans_enum])
                                            if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                            if self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'string':
                                                self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = list(self.adapter.enums_lookup[attribute_name])
                                                self.adapter.should_save = True
                                                if isinstance(property_value,int) and property_value >=0 and property_value < len(self.adapter.enums_lookup[attribute_code_sans_enum]):
                                                    property_value = str(self.adapter.enums_lookup[attribute_code_sans_enum][property_value])
                                                    if self.DEBUG:
                                                        print("OK, switched property value from number to string from enums_lookup: ", property_value, self.adapter.enums_lookup[attribute_name])

                                            else:
                                                if self.DEBUG:
                                                    print("unexpectedly an attribute_code that ends with Enum does not have 'string' as its property type: ", attribute_code,  self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property'])
                                        
                                        elif cluster_name in self.adapter.enums_lookup:
                                            if self.DEBUG:
                                                print("adding enum to device.  cluster_name,enum: ", cluster_name, self.adapter.enums_lookup[cluster_name])
                                            #if not 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] = 'string'
                                            #if self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'string':
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = list(self.adapter.enums_lookup[cluster_name])
                                            self.adapter.should_save = True
                                            if isinstance(property_value,int) and property_value >= 0 and property_value < len(self.adapter.enums_lookup[cluster_name]):
                                                property_value = str(self.adapter.enums_lookup[cluster_name][property_value])
                                                if self.DEBUG:
                                                    print("OK, switched property value from number to string from enums_lookup: ", property_value, self.adapter.enums_lookup[attribute_name])

                                            #else:
                                            #    if self.DEBUG:
                                            #        print("unexpectedly an attribute_code that ends with Enum does not have 'string' as its property type: ", attribute_code,  self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property'])
            
                                        
                                        else:
                                            if self.DEBUG:
                                                print("Interesting, there is enum for an attribute_name that does not end with Enum: ", attribute_name, self.adapter.enums_lookup[attribute_name])
                                    """

                                    # with the enums lookup this should not be necessary anymore
                                    # TODO: Remove? or could override enums here from the supported dict, perhaps to get even nicer names
                                    """
                                    elif attribute_code.endswith('Enum') and \
                                      attribute_code in supported_attributes and \
                                      'enum' in supported_attributes[attribute_code].keys() and \
                                      isinstance(node['attributes_list'][endpoint_name][attribute_code],int) and \
                                      node['attributes_list'][endpoint_name][attribute_code] >= 0 and \
                                      isinstance(supported_attributes[attribute_code]['enum'],list) and \
                                      node['attributes_list'][endpoint_name][attribute_code] < len(supported_attributes[attribute_code]['enum']):
                                        if self.DEBUG:
                                            print("\nWARNING, unexpectedly enums_lookup was not used for: ", attribute_code)
                                        if str(node['attributes_list'][endpoint_name][attribute_code]) in supported_attributes[attribute_code]['enum']:
                                            if self.DEBUG:
                                                print("setting property value to option that was found in enum: ", str(node['attributes_list'][endpoint_name][attribute_code]))
                                            property_value = str(supported_attributes[attribute_code]['enum'][ int(node['attributes_list'][endpoint_name][attribute_code]) ])
                                        #if 'title' in supported_attributes[attribute_code]:
                                        #    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['title'] = str(supported_attributes[attribute_code]['title'])
                                    """

                                    # Make enum options nicer to read
                                    if 'enum' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                        uncameled_enum_options = []
                                        if self.DEBUG:
                                            print("BEFORE: camel case enum options: " + str(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum']))
                                        if str(property_value) in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum']:
                                            property_value = uncamel(property_value).replace('_',' ')
                                            if self.DEBUG:
                                                print("uncameled the property value too: ", property_value)
                                        for enum_option in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum']:
                                            uncameled_enum_options.append(uncamel(enum_option).replace('_',' '))
                                        if self.DEBUG:
                                            print("AFTER: uncameled_enum_options: " + str(uncameled_enum_options))
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'] = uncameled_enum_options

                                        # Ensure there is a 'None' enum option
                                        if not 'None' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum']:
                                            self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum'].append('None')

                                        if property_value == None:
                                            property_value = 'None'
                                        elif not str(property_value) in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['enum']:
                                            if self.DEBUG:
                                                print("\nERROR, did not find property_value in uncameled enum list, setting it to 'None': " + str(property_value))
                                            property_value = 'None'

                                        self.adapter.should_save = True



                                except Exception as ex:
                                    if self.DEBUG:
                                        print("Device: caught error adding enum lists: " + str(ex))
                                        print(traceback.format_exc())


                                #
                                #  APPLY USER OVERRIDES TO PROPERTY
                                #

                                try:

                                    if 'description_customizations' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']:
                                        self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] = self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] | self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description_customizations']

                                except Exception as ex:
                                    if self.DEBUG:
                                        print("Device: caught error adding user customizations: " + str(ex))
                                        print(traceback.format_exc())






                                #
                                # APPLY FROM PERSISTENT DATA
                                #
                                try:
                                    # Apply any found capability dev@types to the thing we're creating
                                    for dev_at_type in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['dev@type']:
                                        if not dev_at_type in self._type:
                                            if self.DEBUG:
                                                print("adding dev_at_type to thing: ", dev_at_type)
                                            self._type.append(dev_at_type)
                                        else:
                                            if self.DEBUG:
                                                print("dev_at_type has already been added to thing: ", dev_at_type)

                                except Exception as ex:
                                    print("Device: caught error applying dev@type to device: " + str(ex))
                                    print(traceback.format_exc())


                            except Exception as ex:
                                if self.DEBUG:
                                    print("\ncaught error trying to upgrade @type: ", ex)
                                    print(traceback.format_exc())


                            try:

                                # If readOnly properties are present, then enable data mute
                                if 'readOnly' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] and bool(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['readOnly']) == True:
                                    add_data_mute = True

                                    if 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'] and \
                                      (self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'integer' or \
                                      self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'float' or \
                                      self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']['type'] == 'number') and \
                                      not str(attribute_name).endswith('BatPercentRemaining'):
                                        add_data_blur = True
                                    

                                # ADD PROPERTY
                                if self.DEBUG:
                                    print("CREATING PROPERTY FROM: \n" + str(self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']) + "\n\n")
                                    print("-- with value: ", property_value)
                                # Add the MatterProperty to this device

                                self.attributes = self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name]

                                if not property_id in self.properties:
                                    if 'type' in self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description']:
                                        self.properties[property_id] = MatterProperty(
                                                    self,
                                                    str(property_id),
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property']['description'].copy(),
                                                    property_value,
                                                    self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property'].copy())
                                    else:
                                        if self.DEBUG:
                                            print("\nERROR, almost created thing with missing type in description: ", property_id, self.adapter.persistent_data['nodez'][device_id]['attributes'][endpoint_name][attribute_code]['property'])

                                elif isinstance(property_value,(str,int,float,bool)):
                                    if self.DEBUG:
                                        print("update_from_node: that property already exists, but will attempt to update its value to: ", property_value)

                                    try:
                                        target_property = self.find_property(str(property_id))

                                        if target_property:
                                            target_property.update(property_value)
                                    except Exception as ex:
                                        if self.DEBUG:
                                            print("caught error trying to upate property_value: ", ex)
                                            print(traceback.format_exc())
                                else:
                                    if self.DEBUG:
                                        print("\nWARNING: update_from_node: that property already exists, but the property_value was an unexpected type: ", property_id, property_value)

                            except Exception as ex:
                                if self.DEBUG:
                                    print("device: caught error creating property: ", ex)
                                    print(traceback.format_exc())



                        except Exception as ex:
                            if self.DEBUG:
                                print("Device: caught general error in generating property: " + str(ex))
                                print(traceback.format_exc())
            else:
                if self.DEBUG:
                    print("Device: error no attributes in node?: ", node)

            # Add Data Mute if relevant. Add it as the last property, so it shows up last in the UI
            if add_data_mute:
                if not 'data_mute' in self.properties:
                    self.properties['data_mute'] = MatterProperty(  
                                    self,                   # device
                                    "data_mute",            # property_id
                                    {                       # description
                                        'title':'Data mute',
                                        'readOnly': False,
                                        'type': 'boolean'
                                    },
                                    self.data_mute,         # value (True or False)
                                    {'id':'data_mute','title': "Data mute"}) # details

            
            if add_data_blur:
                if not 'data_blur' in self.properties:
                    self.properties['data_blur'] = MatterProperty(  
                                    self,                   # device
                                    "data_blur",            # property_id
                                    {                       # description
                                        'title':'Data blur',
                                        'readOnly': False,
                                        'type': 'string',
                                        'enum':self.data_blur_options
                                    },
                                    self.data_blur,         # value (True or False)
                                    {'id':'data_blur','title': "Data blur"}) # details




        except Exception as ex:
            if self.DEBUG:
                print("debug: caught general error adding properties to thing: " + str(ex))
                print(traceback.format_exc())

        if self.DEBUG:
            print("debug: thing has been created.")





    def perform_action(self,action_object):
        if self.DEBUG:
            print("\n\ndebug: in perform_action\n\n")
            print("action_object: ", action_object)
        try:

            command = None
            command_name = None

            endpoint_id = None

            if not isinstance(self.node_id,int):
                print("\nERROR: perform_action: self.node_id is not an integer: ", self.node_id)
                return


            if self.DEBUG:
                print("debug: in perform_action.  dir(action_object): ", str(dir(action_object)))
            action_dict = action_object.as_dict()
            if self.DEBUG:
                print("debug: action_dict: ", str(action_dict))

            if action_dict and 'name' in action_dict:
                if str(action_dict['name']) in self.actions:
                    if 'endpoint_id' in self.actions[str(action_dict['name'])]:
                        endpoint_id = int(self.actions[str(action_dict['name'])]['endpoint_id'])
                        if self.DEBUG:
                            print("OK, got an endpoint_id for action: ", endpoint_id, str(action_dict['name']))

                    if endpoint_id == None:
                        if self.DEBUG:
                            print("\nERROR: perform_action: no endpoint_id in action_dict: ", action_dict)
                        return


                    if self.DEBUG:
                        print("debug: performing action.  action_dict.name: ", action_dict['name'])

                    if str(action_dict['name']) == 'Toggle':
                        command = clusters.OnOff.Commands.Toggle()
                    else:
                        if self.DEBUG:
                            print("matter adapter debug: unexpected action: ", str(action_dict))

                    if command != None:
                        try:
                            command_name = command.__class__.__name__
                            if self.DEBUG:
                                print("perform_action: command_name from command: ", command_name)
                        except:
                            if self.DEBUG:
                                print("\nERROR: perform_action: getting command_name failed")
                            try:
                                command_name = command.__name__
                            except:
                                if self.DEBUG:
                                    print("\nERROR: perform_action: getting command_name failed twice")


                        if command_name == None:
                            if self.DEBUG:
                                print("\nERROR: perform_action: aborting action: getting command_name failed")
                            return




                        if self.DEBUG:
                            #print("set_value: dir of command: ", dir(command))
                            print("debug: perform_action: node_id: ", self.node_id)
                            print("debug: perform_action: endpoint_id: ", endpoint_id)
                            print("debug: perform_action: command.cluster_id", command.cluster_id)
                            print("debug: perform_action: command.command_id", command.command_id)
                            print("debug: perform_action: command_name: ", command_name)



                        #command = clusters.OnOff.Commands.Toggle() # test
                        payload = dataclass_to_dict(command)
                        if self.DEBUG:
                            print("debug: perform_action: set_value: payload: payload,payload.keys(): ", payload, payload.keys())
                        #if len(payload.keys()):
                        if self.DEBUG:
                            print("\n\ndebug: perform_action: Forwarding value to Matter server. payload as dict: " + str(payload))

                        message = {
                            "message_id": "action_command",
                            "command": "device_command",
                            "args": {
                                "node_id": int(self.node_id),
                                "endpoint_id": int(endpoint_id),
                                "payload": payload,
                                "cluster_id": int(command.cluster_id),
                                "command_name": str(command_name)
                            }
                          }


                        if message != None:

                            # send device command
                            if self.DEBUG:
                                dump = json.dumps(message, sort_keys=True, indent=4, separators=(',', ': '))
                                if self.DEBUG:
                                    print("\n.\n) ) )\n.\ndebug: perform_action: sending change value message to the Matter network: " + str(dump))
                            json_message = json.dumps(message)

                            if self.adapter.ws:

                                action_object.start()

                                was_sent = self.adapter.ws.send(json_message)
                                if self.DEBUG:
                                    print("debug: perform_action: message sent? was_sent: ", was_sent)
                                #self.update(value)

                                # Hopefully a new event message will arrive so that the value gets set
                                time.sleep(.1)
                                action_object.finish()

                            else:
                                if self.DEBUG:
                                    print("no websocket connection, cannot send message")


        except Exception as ex:
            if self.DEBUG:
                print("debug: perform_action: caught error in perform action: ", str(ex))
                print(traceback.format_exc())


    def sync_time(self):
        if self.DEBUG:
            print("Device: in sync_time.  self.adapter.timezone_name: ", self.adapter.timezone_name)
            # https://github.com/project-chip/connectedhomeip/blob/master/src/python_testing/matter_testing_infrastructure/matter/testing/timeoperations.py
        try:
            matter_epoch_start = datetime(2000, 1, 1, tzinfo=timezone.utc)
            if self.DEBUG:
                print("matter_epoch_start: ", matter_epoch_start)
            #utc_native = datetime.now(tz=timezone.utc)

            #utc_th_delta = utc_native - datetime(2000, 1, 1, 0, 0, 0, 0, timezone.utc)
            #utc_th_delta_micros = int(utc_th_delta.total_seconds() * 1000000)
            current_tz = None
            try:
                current_tz = ZoneInfo(str(self.adapter.timezone_name))
            except Exception as ex:
                if self.DEBUG:
                    print("\nsync_time: caught ERROR getting timezone info: ", ex)
                try:
                    current_tz = ZoneInfo("UTC")
                except Exception as ex:
                    if self.DEBUG:
                        print("\nsync_time: also caught ERROR getting timezone info for UTC: ", ex)
                        print(traceback.format_exc())
                

            #utc_native = datetime.now(tz=timezone.utc)
            #utc_th_delta = utc_native - datetime(2000, 1, 1, 0, 0, 0, 0, timezone.utc)
            #int(utc_th_delta.total_seconds() * 1000000)



            if current_tz == None:
                if self.DEBUG:
                    print("\nERROR: sync_time: current_tz is None. Aborting.")
            else:
                now = datetime.now(current_tz)
                utc_now = now.astimezone(ZoneInfo("UTC"))

                total_offset = int(now.utcoffset().total_seconds()) if now.utcoffset() else 0
                utc_offset = total_offset
                dst_offset = 0
                dt_utc = utc_now.astimezone(timezone.utc)
                microstamp = int((dt_utc - matter_epoch_start).total_seconds() * 1000000)
                a_year_later = microstamp + 31536000000000

                for command_id in ['SetTimeZone','SetDSTOffset','SetUTCTime']:
                    if self.DEBUG:
                        print("\nsync_time: command_id: ", command_id)

                    command_name = None
                    command = None

                    if command_id == 'SetTimeZone':
                        command = clusters.TimeSynchronization.Commands.SetTimeZone()
                    elif command_id == 'SetDSTOffset':
                        command = clusters.TimeSynchronization.Commands.SetDSTOffset()
                    elif command_id == 'SetUTCTime':
                        command = clusters.TimeSynchronization.Commands.SetUTCTime()

                    if not command:
                        if self.DEBUG:
                            print("error: sync_time: no command")
                        continue

                    try:
                        command_name = command.__class__.__name__
                    except:
                        try:
                            command_name = command.__name__
                        except:
                            if self.DEBUG:
                                print("\nERROR: device sync_time: getting command_name failed twice")

                    if command_name:
                        if self.DEBUG:
                            print("sync_time: command_name: ", command_name)
                        #command = clusters.OnOff.Commands.Toggle() # test
                        payload = dataclass_to_dict(command)
                        if command_id == 'SetTimeZone':
                            payload["timeZone"] = [{"offset": utc_offset, "validAt": 0}]
                        elif command_id == 'SetDSTOffset':
                            payload["DSTOffset"] = [{"offset": dst_offset, "validStarting": 0, "validUntil": a_year_later,}]
                        elif command_id == 'SetUTCTime':
                            payload["UTCTime"] = microstamp
                            payload["granularity"] = 4

                        message = {
                            "message_id": "timesync_command",
                            "command": "device_command",
                            "args": {
                                "node_id": int(self.node_id),
                                "endpoint_id": self.timesync_endpoint_id,
                                "payload": payload,
                                "cluster_id": int(command.cluster_id),
                                "command_name": str(command_name)
                            }
                        }


                        if message != None:

                            # send device command
                            if self.DEBUG:
                                dump = json.dumps(message, sort_keys=True, indent=4, separators=(',', ': '))
                                if self.DEBUG:
                                    print("\n.\n) ) )\n.\ndebug: sync_time: sending change value message to the Matter network: " + str(dump))
                            json_message = json.dumps(message)

                            if self.adapter.ws:
                                was_sent = self.adapter.ws.send(json_message)
                                if self.DEBUG:
                                    print("debug: sync_time: message sent? was_sent: ", was_sent)

                                # This should always be true:
                                if self.id in self.adapter.reconnected_devices:
                                    self.adapter.reconnected_devices[self.id]['last_time_sync_attempt_timestamp'] = int(time.time())
                                else:
                                    if self.DEBUG:
                                        print("Error: Device: sync_time: thing_id was not in self.adapter.reconnected_devices, cannot update last_time_sync_attempt_timestamp")

        except Exception as ex:
            if self.DEBUG:
                print("caught error in sync_time: ", ex)
                print(traceback.format_exc())



    def flush_data_blur_buffers(self):
        if self.DEBUG:
            print("Device: in flush_data_blur_buffers")

        all_properties = self.get_property_descriptions()
        if self.DEBUG:
            print("Device: flush_data_blur_buffers:  all_properties: ", all_properties)
        #for property_id in all_properties.keys():
        #for property_id, property_description in all_properties.items():
        for property_id in all_properties.keys():
            try:
                if self.DEBUG:
                    print("Device: flush_data_blur_buffers: looping over property_id: ", property_id)
                prop = self.find_property(property_id)
                if prop:
                    # Attempt to set the property's value from accumulated buffer values (if there are any), and then clear its blur_buffer
                    prop.update_from_blur_buffer()

            except Exception as ex:
                print("\nDevice: flush_data_blur_buffers: caught ERROR looping over properties: ", ex)
                print(traceback.format_exc())
