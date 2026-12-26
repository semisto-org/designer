# « Messages vocaux »: a message of a map's live discussion or of a team's
# channel can be spoken (see the Voiced concern). The sound is an attachment;
# its length and the outline drawn under it are kept here.
class AddVoiceToMessages < ActiveRecord::Migration[8.1]
  def change
    %i[comments team_messages].each do |table|
      add_column table, :voice_seconds, :integer
      add_column table, :voice_peaks, :integer, array: true, default: [], null: false
    end
  end
end
